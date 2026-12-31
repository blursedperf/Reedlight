import Darwin
import Foundation

/** A file or folder as the page sees it (HostStat in packages/api/src/host.ts). */
struct HostStat: Equatable {
	var type: String
	var size: Int
	/** Milliseconds since 1970, rounded, as desktop. */
	var mtime: Int
	var ctime: Int
	/** Not downloaded to this device yet (iCloud). */
	var pending = false

	var json: [String: Any] {
		var j: [String: Any] = ["type": type, "size": size, "mtime": mtime, "ctime": ctime]
		if pending { j["pending"] = true }
		return j
	}
}

/** An error the page sees; `code` is set for the ones it acts on (`conflict`, from the conflict guard). */
struct TroveError: Error, Equatable {
	let message: String
	var code: String?
	init(_ message: String, code: String? = nil) { self.message = message; self.code = code }
}

/**
 * The trove on disk: every HostFs call, with the desktop host's behaviour (the fs:* handlers in
 * packages/app/src/main/main.ts) and the checks in docs/mobile/decisions.md §5. Paths are relative to the root,
 * with forward slashes; a path that leaves the root, by name or through a symlink, is refused. Reads and writes go
 * through NSFileCoordinator, and writes are atomic.
 */
final class TroveFS {
	let root: URL
	/** The root with symlinks resolved, for the containment check. */
	let realRoot: String
	private let fm = FileManager.default
	/** For the conflict guard: the modification time Ragstone last read or wrote, by trove path. */
	private var known: [String: Int] = [:]
	private let knownLock = NSLock()
	private var key: Data?
	private let keyLock = NSLock()
	/** Opens the trove's locked attachments: only while the page has the trove unlocked, and never on disk. */
	var fileKey: Data? {
		get { keyLock.lock(); defer { keyLock.unlock() }; return key }
		set { keyLock.lock(); defer { keyLock.unlock() }; key = newValue }
	}
	/** How long reading a file waits for iCloud to download it. */
	var downloadWait: TimeInterval = 60
	/**
	 * iCloud's versions by the token the page knows them by: the note, and iCloud's own identifier for the version
	 * (`persistentIdentifier`). A version keeps its token for as long as it is listed. Its time cannot name it:
	 * several versions can share one, and a version may have none.
	 */
	private var versionTokens: [String: (path: String, identifier: NSObject)] = [:]
	private let versionLock = NSLock()

	init(root: URL) throws {
		let root = root.standardizedFileURL
		guard let real = Self.realpath(root.path), Self.isFolder(real) else { throw TroveError("The trove folder is missing") }
		self.root = root
		self.realRoot = real
	}

	// MARK: Paths

	/** The file URL for a trove path, or an error if it is not a string, holds NUL, or leaves the root. */
	func resolve(_ rel: Any?) throws -> URL {
		guard let rel = rel as? String, !rel.contains("\0") else { throw TroveError("Invalid path") }
		var parts: [String] = []
		for part in rel.drop(while: { $0 == "/" || $0 == "\\" }).split(separator: "/", omittingEmptySubsequences: true) {
			if part == "." { continue }
			if part == ".." {
				guard !parts.isEmpty else { throw TroveError("Path outside the trove: \(rel)") }
				parts.removeLast()
				continue
			}
			parts.append(String(part))
		}
		let url = parts.reduce(root) { $0.appendingPathComponent($1) }
		// The nearest part that exists, symlinks followed, must really be inside the root. A symlink that leads
		// nowhere cannot be resolved, so it is refused too.
		var probe = url
		while !Self.exists(probe.path) && probe.path != root.path { probe.deleteLastPathComponent() }
		guard let real = Self.realpath(probe.path), Self.inside(realRoot, real) else { throw TroveError("Path outside the trove: \(rel)") }
		return url
	}

	/** The trove path of a URL under the root. */
	func relative(_ url: URL) -> String {
		String(url.standardizedFileURL.path.dropFirst(root.path.count)).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
	}

	static func inside(_ base: String, _ path: String) -> Bool {
		path == base || path.hasPrefix(base.hasSuffix("/") ? base : base + "/")
	}

	static func realpath(_ path: String) -> String? {
		guard let r = Darwin.realpath(path, nil) else { return nil }
		defer { free(r) }
		return String(cString: r)
	}

	/** True if something is at the path, a symlink included (not followed). */
	static func exists(_ path: String) -> Bool {
		var st = Darwin.stat()
		return lstat(path, &st) == 0
	}

	static func isFolder(_ path: String) -> Bool {
		var dir: ObjCBool = false
		return FileManager.default.fileExists(atPath: path, isDirectory: &dir) && dir.boolValue
	}

	static func isSymlink(_ path: String) -> Bool {
		var st = Darwin.stat()
		return lstat(path, &st) == 0 && (st.st_mode & S_IFMT) == S_IFLNK
	}

	private func refuseRoot(_ url: URL) throws {
		if url.path == root.path { throw TroveError("Cannot remove the trove") }
	}

	// MARK: iCloud downloads

	/** The stand-in iCloud leaves for a file not downloaded: ".Name.md.icloud" beside where it will be. */
	static func standIn(for url: URL) -> URL {
		url.deletingLastPathComponent().appendingPathComponent(".\(url.lastPathComponent).icloud")
	}

	/** The file a stand-in is for ("Name.md" for ".Name.md.icloud"), or nil if the name is not a stand-in. */
	static func standInTarget(_ name: String) -> String? {
		guard name.hasPrefix("."), name.hasSuffix(".icloud"), name.count > ".".count + ".icloud".count else { return nil }
		return String(name.dropFirst().dropLast(".icloud".count))
	}

	/** True when the file is in iCloud but not on this device: a stand-in, or a file without its contents yet. */
	func isPending(_ url: URL) -> Bool {
		if !Self.exists(url.path) { return Self.exists(Self.standIn(for: url).path) }
		guard let v = try? url.resourceValues(forKeys: [.isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey]),
			v.isUbiquitousItem == true, let status = v.ubiquitousItemDownloadingStatus else { return false }
		return status != .current && status != .downloaded
	}

	/** Ask iCloud to bring the file to this device (nothing happens for a file that is not in iCloud). */
	func startDownload(_ url: URL) {
		try? fm.startDownloadingUbiquitousItem(at: url)
	}

	/** Wait for a file iCloud is still downloading (starting the download), up to `downloadWait`. */
	private func ensureDownloaded(_ url: URL) throws {
		guard isPending(url) else { return }
		startDownload(url)
		let until = Date().addingTimeInterval(downloadWait)
		while isPending(url) {
			if Date() > until { throw TroveError("“\(url.lastPathComponent)” is still downloading from iCloud. Try again in a moment.") }
			Thread.sleep(forTimeInterval: 0.25)
		}
	}

	// MARK: The conflict guard

	/**
	 * Files the guard covers: everything but the settings in .ragstone/, which stay last-write-wins as on desktop
	 * (decisions.md §5).
	 */
	static func guarded(_ rel: String) -> Bool {
		!(rel == ".ragstone" || rel.hasPrefix(".ragstone/"))
	}

	private func remember(_ rel: String, _ mtime: Int?) {
		knownLock.lock(); defer { knownLock.unlock() }
		known[rel] = mtime
	}

	/** Forget a path and everything under it (removed), or move what is remembered (renamed). */
	private func forget(_ rel: String, movingTo dest: String? = nil) {
		knownLock.lock(); defer { knownLock.unlock() }
		for (path, mtime) in known where path == rel || path.hasPrefix(rel + "/") {
			known[path] = nil
			if let dest { known[dest + path.dropFirst(rel.count)] = mtime }
		}
	}

	/** Refuse to replace a file that changed on disk since Ragstone last read or wrote it. */
	private func check(_ rel: String, _ url: URL) throws {
		guard Self.guarded(rel) else { return }
		knownLock.lock()
		let last = known[rel]
		knownLock.unlock()
		guard let last, let now = statOf(url), now.mtime != last else { return }
		throw TroveError("“\(rel)” changed on disk since Ragstone read it", code: "conflict")
	}

	// MARK: Coordination

	private func reading<T>(_ url: URL, _ body: (URL) throws -> T) throws -> T {
		var coordError: NSError?
		var result: Result<T, Error> = .failure(TroveError("Could not read \(relative(url))"))
		NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordError) { u in
			result = Result { try body(u) }
		}
		if let coordError { throw coordError }
		return try result.get()
	}

	private func writing<T>(_ url: URL, _ options: NSFileCoordinator.WritingOptions = .forReplacing, _ body: (URL) throws -> T) throws -> T {
		var coordError: NSError?
		var result: Result<T, Error> = .failure(TroveError("Could not write \(relative(url))"))
		NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: options, error: &coordError) { u in
			result = Result { try body(u) }
		}
		if let coordError { throw coordError }
		return try result.get()
	}

	// MARK: HostFs

	func stat(_ rel: Any?) throws -> HostStat? {
		statOf(try resolve(rel))
	}

	func statOf(_ url: URL) -> HostStat? {
		let ms = { (d: Any?) in Int(((d as? Date)?.timeIntervalSince1970 ?? 0) * 1000 + 0.5) }
		guard let a = try? fm.attributesOfItem(atPath: url.resolvingSymlinksInPath().path) else {
			// Only iCloud's stand-in is here: the file, not downloaded yet.
			let standIn = Self.standIn(for: url)
			guard Self.exists(standIn.path), let s = try? fm.attributesOfItem(atPath: standIn.path) else { return nil }
			return HostStat(type: "file", size: 0, mtime: ms(s[.modificationDate]), ctime: ms(s[.creationDate] ?? s[.modificationDate]), pending: true)
		}
		let folder = (a[.type] as? FileAttributeType) == .typeDirectory
		return HostStat(type: folder ? "folder" : "file", size: (a[.size] as? NSNumber)?.intValue ?? 0, mtime: ms(a[.modificationDate]), ctime: ms(a[.creationDate] ?? a[.modificationDate]), pending: !folder && isPending(url))
	}

	func exists(_ rel: Any?) throws -> Bool {
		let url = try resolve(rel)
		return fm.fileExists(atPath: url.path) || Self.exists(Self.standIn(for: url).path)
	}

	/**
	 * Every file and folder under `rel` (the whole trove for ""), skipping names that start with "." and symlinks.
	 * Files iCloud has not downloaded are listed `pending`; notes among them start downloading (other files, such as
	 * recordings, only when opened).
	 */
	func tree(_ rel: Any?) throws -> [(path: String, stat: HostStat)] {
		let start = try resolve(rel)
		var out: [(path: String, stat: HostStat)] = []
		func walk(_ dir: URL) {
			guard let names = try? fm.contentsOfDirectory(atPath: dir.path) else { return }
			let present = Set(names)
			var listed = names.filter { !$0.hasPrefix(".") }
			// Stand-ins: list the file they are for, unless it is here already.
			for name in names { if let target = Self.standInTarget(name), !present.contains(target), !target.hasPrefix(".") { listed.append(target) } }
			for name in listed.sorted() {
				let url = dir.appendingPathComponent(name)
				if Self.isSymlink(url.path) { continue }
				guard let st = statOf(url) else { continue }
				if st.pending, url.pathExtension.lowercased() == "md" { startDownload(url) }
				out.append((relative(url), st))
				if st.type == "folder" { walk(url) }
			}
		}
		walk(start)
		return out
	}

	func read(_ rel: Any?) throws -> String {
		let data = try readBinary(rel)
		guard let text = String(data: data, encoding: .utf8) else { throw TroveError("Not UTF-8 text: \(rel as? String ?? "")") }
		return text
	}

	/** A file's contents, a locked one opened. */
	func readBinary(_ rel: Any?) throws -> Data {
		let data = try readRaw(rel)
		guard LockedFile.isLocked(data) else { return data }
		guard let key = fileKey else { throw Self.lockedError }
		return try LockedFile.open(data, key: key)
	}

	/** A file's bytes as they are on disk. */
	private func readRaw(_ rel: Any?) throws -> Data {
		let url = try resolve(rel)
		let path = relative(url)
		try ensureDownloaded(url)
		return try reading(url) { u in
			let before = statOf(u)
			let data = try Data(contentsOf: u)
			remember(path, before?.mtime)
			return data
		}
	}

	/** Atomic write: a hidden temporary file beside the old one replaces it. Creates missing parent folders. */
	@discardableResult
	func write(_ rel: Any?, _ data: Data) throws -> HostStat {
		let url = try resolve(rel)
		if Self.isFolder(url.path) { throw TroveError("A folder is there: \(relative(url))") }
		let path = relative(url)
		return try writing(url) { u in
			try check(path, u)
			try fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
			let tmp = u.deletingLastPathComponent().appendingPathComponent(".\(u.lastPathComponent).\(UUID().uuidString).ragstone-tmp")
			do {
				try data.write(to: tmp)
				guard Darwin.rename(tmp.path, u.path) == 0 else { throw TroveError("Could not save \(relative(u)): \(String(cString: strerror(errno)))") }
			} catch {
				try? fm.removeItem(at: tmp)
				throw error
			}
			guard let st = statOf(u) else { throw TroveError("Could not save \(relative(u))") }
			remember(path, st.mtime)
			return st
		}
	}

	// MARK: Locked attachments (LockedFile.swift)

	static let lockedError = TroveError("This file is encrypted. Unlock Ragstone to open it.", code: "locked")
	/** How long a file must have been left alone before `lock` with `settled` touches it. */
	static let settleTime: TimeInterval = 30

	/** Write `data` as a locked file. */
	func writeLocked(_ rel: Any?, _ data: Data) throws -> HostStat {
		guard let key = fileKey else { throw Self.lockedError }
		return try write(rel, try LockedFile.lock(data, key: key))
	}

	/** Lock a file on disk. With `settled`, nil if it changed so lately that it may still be being copied in. */
	func lock(_ rel: Any?, settled: Bool) throws -> HostStat? {
		guard let key = fileKey else { throw Self.lockedError }
		let url = try resolve(rel)
		if settled {
			if isPending(url) { return nil }
			var st = Darwin.stat()
			guard fstatat(AT_FDCWD, url.path, &st, 0) == 0 else { throw TroveError("Not found: \(relative(url))") }
			let changed = max(st.st_ctimespec.tv_sec, st.st_mtimespec.tv_sec)
			if !LockedFile.isLocked(at: url), abs(Date().timeIntervalSince1970 - Double(changed)) < Self.settleTime { return nil }
		}
		return try rewrite(url, unless: { LockedFile.isLocked(at: $0) }) { try LockedFile.lock(from: $0, to: $1, key: key) }
	}

	/** Take a file's lock off on disk: every piece is checked before the locked file is replaced. */
	func unlock(_ rel: Any?) throws -> HostStat {
		guard let key = fileKey else { throw Self.lockedError }
		return try rewrite(try resolve(rel), unless: { !LockedFile.isLocked(at: $0) }) { try LockedFile.unlock(from: $0, to: $1, key: key) }
	}

	/** Which of these files are locked on disk. Ones not downloaded yet are left out. */
	func locked(among rels: [String]) -> [String] {
		rels.filter { rel in
			guard let url = try? resolve(rel), !isPending(url) else { return false }
			return LockedFile.isLocked(at: url)
		}
	}

	/** Put what `body` writes in the place of a file, whole or not at all; refused if the file changed meanwhile. */
	private func rewrite(_ url: URL, unless done: (URL) -> Bool, _ body: (FileHandle, FileHandle) throws -> Void) throws -> HostStat {
		let path = relative(url)
		try ensureDownloaded(url)
		return try writing(url) { u in
			guard let before = statOf(u), before.type == "file" else { throw TroveError("Not found: \(path)") }
			if done(u) { return before }
			let tmp = u.deletingLastPathComponent().appendingPathComponent(".\(u.lastPathComponent).\(UUID().uuidString).ragstone-tmp")
			do {
				guard fm.createFile(atPath: tmp.path, contents: nil) else { throw TroveError("Could not save \(path)") }
				let from = try FileHandle(forReadingFrom: u)
				defer { try? from.close() }
				let to = try FileHandle(forWritingTo: tmp)
				defer { try? to.close() }
				try body(from, to)
				try to.synchronize()
				guard statOf(u) == before else { throw TroveError("“\(path)” was changed by another app. Try again in a moment.") }
				guard Darwin.rename(tmp.path, u.path) == 0 else { throw TroveError("Could not save \(path): \(String(cString: strerror(errno)))") }
			} catch {
				try? fm.removeItem(at: tmp)
				throw error
			}
			guard let st = statOf(u) else { throw TroveError("Could not save \(path)") }
			remember(path, st.mtime)
			return st
		}
	}

	@discardableResult
	func append(_ rel: Any?, _ data: Data) throws -> HostStat {
		let url = try resolve(rel)
		return try writing(url, .forMerging) { u in
			try fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
			if !fm.fileExists(atPath: u.path) { fm.createFile(atPath: u.path, contents: nil) }
			let handle = try FileHandle(forWritingTo: u)
			defer { try? handle.close() }
			try handle.seekToEnd()
			try handle.write(contentsOf: data)
			guard let st = statOf(u) else { throw TroveError("Could not save \(relative(u))") }
			remember(relative(u), st.mtime)
			return st
		}
	}

	func mkdir(_ rel: Any?) throws {
		let url = try resolve(rel)
		try writing(url) { try fm.createDirectory(at: $0, withIntermediateDirectories: true) }
	}

	/** Direct children of a folder, hidden names included. */
	func list(_ rel: Any?) throws -> (files: [String], folders: [String]) {
		let url = try resolve(rel)
		var files: [String] = [], folders: [String] = []
		for name in try fm.contentsOfDirectory(atPath: url.path).sorted() {
			let child = url.appendingPathComponent(name)
			if !Self.isSymlink(child.path) && Self.isFolder(child.path) { folders.append(relative(child)) } else { files.append(relative(child)) }
		}
		return (files, folders)
	}

	/** Remove a file (not a folder: that is rmdir). */
	func remove(_ rel: Any?) throws {
		let url = try resolve(rel)
		if !Self.isSymlink(url.path) && Self.isFolder(url.path) { throw TroveError("A folder, not a file: \(relative(url))") }
		try writing(url, .forDeleting) { try fm.removeItem(at: $0) }
		forget(relative(url))
	}

	/** Remove a folder: with everything in it if `recursive`, otherwise only when it is empty. */
	func rmdir(_ rel: Any?, recursive: Bool) throws {
		let url = try resolve(rel)
		try refuseRoot(url)
		guard Self.isFolder(url.path) else { throw TroveError("Not a folder: \(relative(url))") }
		if !recursive, !(try fm.contentsOfDirectory(atPath: url.path)).isEmpty { throw TroveError("The folder is not empty: \(relative(url))") }
		try writing(url, .forDeleting) { try fm.removeItem(at: $0) }
		forget(relative(url))
	}

	/** Move or rename; replaces what is at `to`, as desktop does. Creates missing parent folders. */
	func rename(_ from: Any?, _ to: Any?) throws {
		let a = try resolve(from), b = try resolve(to)
		try refuseRoot(a)
		guard Self.exists(a.path) else { throw TroveError("Not found: \(relative(a))") }
		var coordError: NSError?
		var result: Result<Void, Error> = .success(())
		let coordinator = NSFileCoordinator(filePresenter: nil)
		coordinator.coordinate(writingItemAt: a, options: .forMoving, writingItemAt: b, options: .forReplacing, error: &coordError) { ua, ub in
			result = Result {
				try fm.createDirectory(at: ub.deletingLastPathComponent(), withIntermediateDirectories: true)
				guard Darwin.rename(ua.path, ub.path) == 0 else { throw TroveError("Could not move \(relative(ua)): \(String(cString: strerror(errno)))") }
				coordinator.item(at: ua, didMoveTo: ub)
			}
		}
		if let coordError { throw coordError }
		try result.get()
		forget(relative(a), movingTo: relative(b))
	}

	/** Copy a file; replaces what is at `to`, atomically. */
	func copy(_ from: Any?, _ to: Any?) throws {
		// As it is on disk: a copy of a locked file is locked.
		let data = try readRaw(from)
		try write(to, data)
	}

	/** Move to the trash; where the folder has none, to <trove>/.trash/. False if neither worked. */
	func trash(_ rel: Any?) throws -> Bool {
		let url = try resolve(rel)
		try refuseRoot(url)
		guard Self.exists(url.path) else { return false }
		if (try? writing(url, .forDeleting, { try fm.trashItem(at: $0, resultingItemURL: nil) })) != nil {
			forget(relative(url))
			return true
		}
		let bin = root.appendingPathComponent(".trash", isDirectory: true)
		let base = url.deletingPathExtension().lastPathComponent, ext = url.pathExtension
		var dest = bin.appendingPathComponent(url.lastPathComponent)
		var n = 2
		while Self.exists(dest.path) {
			dest = bin.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
			n += 1
		}
		do {
			try fm.createDirectory(at: bin, withIntermediateDirectories: true)
			try rename(relative(url), relative(dest))
			return true
		} catch {
			return false
		}
	}

	// MARK: Versions from other devices

	/** Another version of a file, kept by the sync service until you choose (HostConflict in host.ts). */
	struct Conflict: Equatable {
		var id: String
		var path: String
		var from: String
		var mtime: Int

		var json: [String: Any] { ["id": id, "path": path, "from": from, "mtime": mtime] }
	}

	/** Syncthing's name for another device's version: "Note.sync-conflict-20261127-090500-ABCDEFG.md". */
	static let syncthingPattern = try! NSRegularExpression(pattern: #"^(.*)\.sync-conflict-(\d{8})-(\d{6})-([A-Z0-9]{7})(\.[^./]+)?$"#)

	/** The file a Syncthing conflict file is for, and the device it came from; nil for any other name. */
	static func syncthingOriginal(_ rel: String) -> (path: String, device: String)? {
		let dir = (rel as NSString).deletingLastPathComponent, name = (rel as NSString).lastPathComponent
		let ns = name as NSString
		guard let m = syncthingPattern.firstMatch(in: name, range: NSRange(location: 0, length: ns.length)) else { return nil }
		let base = ns.substring(with: m.range(at: 1))
		let ext = m.range(at: 5).location == NSNotFound ? "" : ns.substring(with: m.range(at: 5))
		let original = base + ext
		return (dir.isEmpty ? original : dir + "/" + original, ns.substring(with: m.range(at: 4)))
	}

	/**
	 * Every version from another device: iCloud's unresolved conflict versions (found through each file's "has
	 * unresolved conflicts" flag, so only those files are asked for versions), and Syncthing's conflict files.
	 */
	func conflicts() throws -> [Conflict] {
		var out: [Conflict] = []
		for e in try tree("") where e.stat.type == "file" {
			let url = root.appendingPathComponent(e.path)
			if let (original, device) = Self.syncthingOriginal(e.path), fm.fileExists(atPath: root.appendingPathComponent(original).path) {
				out.append(Conflict(id: "syncthing:\(e.path)", path: original, from: "Syncthing (device \(device))", mtime: e.stat.mtime))
				continue
			}
			guard (try? url.resourceValues(forKeys: [.ubiquitousItemHasUnresolvedConflictsKey]))?.ubiquitousItemHasUnresolvedConflicts == true else { continue }
			for v in NSFileVersion.unresolvedConflictVersionsOfItem(at: url) ?? [] {
				let mtime = v.modificationDate.map { Int($0.timeIntervalSince1970 * 1000 + 0.5) } ?? e.stat.mtime
				out.append(Conflict(id: "icloud:\(token(for: v, path: e.path)):\(e.path)", path: e.path, from: v.localizedNameOfSavingComputer ?? "another device", mtime: mtime))
			}
		}
		return out
	}

	/** The token for an iCloud version of `path`: the one it already has, or a new one. */
	private func token(for version: NSFileVersion, path: String) -> String {
		let identifier = version.persistentIdentifier as! NSObject
		versionLock.lock(); defer { versionLock.unlock() }
		if let (token, _) = versionTokens.first(where: { $0.value.path == path && $0.value.identifier.isEqual(identifier) }) { return token }
		let token = UUID().uuidString
		versionTokens[token] = (path, identifier)
		return token
	}

	/** The other version behind an id: a Syncthing file, or one of iCloud's versions of a note. */
	private enum Other {
		case syncthing(file: URL, original: URL)
		case icloud(version: NSFileVersion, original: URL)
	}

	private func other(_ id: Any?) throws -> Other {
		guard let id = id as? String else { throw TroveError("Not a version") }
		if id.hasPrefix("syncthing:") {
			let rel = String(id.dropFirst("syncthing:".count))
			guard let (original, _) = Self.syncthingOriginal(rel) else { throw TroveError("Not a version") }
			return .syncthing(file: try resolve(rel), original: try resolve(original))
		}
		if id.hasPrefix("icloud:") {
			let rest = id.dropFirst("icloud:".count)
			guard let colon = rest.firstIndex(of: ":") else { throw TroveError("Not a version") }
			let token = String(rest[..<colon]), path = String(rest[rest.index(after: colon)...])
			let url = try resolve(path)
			versionLock.lock()
			let known = versionTokens[token]
			versionLock.unlock()
			guard let known, known.path == path else { throw TroveError("Not a version") }
			// Still one of the note's unresolved versions (settled elsewhere, it is gone).
			let match = (NSFileVersion.unresolvedConflictVersionsOfItem(at: url) ?? []).first { ($0.persistentIdentifier as! NSObject).isEqual(known.identifier) }
			guard let match else { throw TroveError("That version is not there any more (another device may have settled it)") }
			return .icloud(version: match, original: url)
		}
		throw TroveError("Not a version")
	}

	/** The other version's text, to compare. */
	func readConflict(_ id: Any?) throws -> String {
		let data: Data
		switch try other(id) {
		case .syncthing(let file, _): data = try reading(file) { try Data(contentsOf: $0) }
		case .icloud(let version, _): data = try Self.contents(of: version)
		}
		guard let text = String(data: data, encoding: .utf8) else { throw TroveError("That version is not text") }
		return text
	}

	/**
	 * Settle a conflict: keep this device's version ("mine"), the other ("theirs"), or both (the other written at
	 * `copyPath`, through the usual path checks). The version not kept is removed; nothing else is touched.
	 */
	func resolveConflict(_ id: Any?, keep: String, copyPath: Any?) throws {
		guard ["mine", "theirs", "both"].contains(keep) else { throw TroveError("Keep which?") }
		switch try other(id) {
		case .syncthing(let file, let original):
			switch keep {
			case "theirs":
				let data = try reading(file) { try Data(contentsOf: $0) }
				forget(relative(original))
				try write(relative(original), data)
				_ = try trash(relative(file))
			case "both":
				guard copyPath is String else { throw TroveError("Where should the other version go?") }
				try rename(relative(file), copyPath)
			default:
				_ = try trash(relative(file))
			}
		case .icloud(let version, let original):
			if keep == "both" {
				guard copyPath is String else { throw TroveError("Where should the other version go?") }
				try write(copyPath, try Self.contents(of: version))
			}
			if keep == "theirs" {
				try writing(original) { u in _ = try version.replaceItem(at: u, options: []) }
				forget(relative(original))
			}
			version.isResolved = true
			try? version.remove()
			forgetVersion(id)
		}
	}

	/** An iCloud version's bytes; a clear error when iCloud has not brought them to this device. */
	private static func contents(of version: NSFileVersion) throws -> Data {
		do { return try Data(contentsOf: version.url) } catch {
			if !version.hasLocalContents { throw TroveError("That version has not downloaded to this device yet. Keep Ragstone open on Wi-Fi for a minute and try again") }
			throw error
		}
	}

	private func forgetVersion(_ id: Any?) {
		guard let id = id as? String, id.hasPrefix("icloud:"), let colon = id.dropFirst(7).firstIndex(of: ":") else { return }
		versionLock.lock(); defer { versionLock.unlock() }
		versionTokens[String(id.dropFirst(7)[..<colon])] = nil
	}
}
