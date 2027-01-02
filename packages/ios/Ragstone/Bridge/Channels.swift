import Foundation

/** An error the page sees as the rejection of its call. */
struct BridgeError: Error, Equatable {
	let message: String
	init(_ message: String) { self.message = message }
}

/** The clipboard, as the bridge needs it (UIPasteboard in the app, a stand-in in tests). */
protocol TextClipboard: AnyObject {
	var text: String? { get set }
}

/**
 * Answers the page's calls by channel name. The names are the desktop IPC channels (packages/app/src/main/preload.ts);
 * the Phase 0 list is in packages/ios/README.md. Every channel checks its arguments, and an unknown one is an error.
 * Answers are plain JSON values (dictionaries, arrays, strings, numbers, NSNull), which WebKit hands to the page.
 */
final class Channels {
	/** The built page: Resources/app/ in the bundle. */
	let root: URL
	let defaults: UserDefaults
	let clipboard: TextClipboard
	let formFactor: String
	let appVersion: String
	let troves: Troves
	/** Called with the token of app:quit-ready: the page has saved. */
	var onQuitReady: ((String) -> Void)?
	/** Shows the folder picker; answers with the folder, or nil if it was cancelled (main thread). */
	var chooseFolder: ((@escaping (URL?) -> Void) -> Void)?
	/** A new trove: asks its name, to make it in the iCloud folder, or to choose another folder instead. */
	var askNewTrove: ((@escaping (NewTrove) -> Void) -> Void)?

	enum NewTrove { case inCloud(String), elsewhere, cancelled }
	/** Reloads the page, after another trove opened (main thread). */
	var reload: (() -> Void)?
	/** Opens the Files app at a folder (main thread). */
	var showInFiles: ((URL) -> Void)?
	/** Prints a page (HTML) to PDF: page size, landscape; answers with the PDF (main thread, Printer.swift). */
	var printPDF: ((String, String?, Bool, @escaping (Result<Data, Error>) -> Void) -> Void)?
	/** Cover the window as the app goes to the background (app:coverInBackground: locked notes are open). */
	var coverInBackground = false
	/** Colours the window background and status bar to match the active surface (app:themeChrome: hex bg, darkTop). */
	var onThemeChrome: ((String, Bool) -> Void)?
	/** Opens the share sheet for a file; calls back when it closes (main thread). */
	var shareFile: ((URL, @escaping () -> Void) -> Void)?
	#if DEBUG
	/** A smoke run: host:info says so, and smoke:* channels answer. */
	var smoke: SmokeRun?
	/** Sends app:system-lock to the page (smoke:system-lock, as if the device locked). */
	var systemLock: (() -> Void)?
	/** A picture of the page as it is now, as a PNG (smoke:capture, screenshot runs only). */
	var capture: ((@escaping (Data?) -> Void) -> Void)?
	#endif

	/** Channels answered later, on the main thread (they show something first). */
	/** The app-wide settings the page may change with app:setConfig. */
	static let pageSettings: Set<String> = ["hotkeys", "troveTemplates", "windowFrame"]
		static let later: Set<String> = ["app:chooseVault", "app:printToPdf", "app:shareFile", "smoke:capture"]
	/** Channels that change which trove is open, or touch UIKit: answered on the main thread. */
	static let mainThread: Set<String> = ["clipboard:readText", "clipboard:writeText", "app:quit-ready", "app:recent", "app:openVault", "app:forgetVault", "app:openExample", "app:showItemInFolder", "app:coverInBackground", "app:themeChrome"]
	/** The most a new trove's planks file may hold. */
	static let maxPlanksJSON = 1_000_000
	/** The most a page printed to PDF may hold, as desktop. */
	static let maxPrintHTML = 50_000_000

	static let configKey = "config"
	static let dictionaryLanguages: Set<String> = ["en-AU", "en-GB", "en-US"]
	static let pdfKinds: Set<String> = ["standard_fonts", "cmaps"]

	init(root: URL, defaults: UserDefaults, clipboard: TextClipboard, formFactor: String, appVersion: String, troves: Troves) {
		self.root = root
		self.troves = troves
		self.defaults = defaults
		self.clipboard = clipboard
		self.formFactor = formFactor
		self.appVersion = appVersion
	}

	func answer(_ channel: String, _ args: [Any]) throws -> Any {
		switch channel {
		case "host:info":
			let vault: Any = troves.current.map { ["path": $0.location, "name": $0.name] } ?? NSNull()
			var info: [String: Any] = ["platform": "ios", "appVersion": appVersion, "formFactor": formFactor, "vault": vault]
			#if DEBUG
			if let smoke, smoke.runChecks { info["isSmoke"] = true }
			if smoke?.shotsFolder != nil { info["isShots"] = true }
			// The App Store's screenshots (npm run shots:store): a tour of its own, with a small law trove.
			if smoke?.shotsFolder != nil, ProcessInfo.processInfo.environment["RAGSTONE_STORE_SHOTS"] == "1" { info["isStoreShots"] = true }
			#endif
			return info
		#if DEBUG
		case "smoke:report" where smoke != nil:
			let report: Any = args.first ?? NSNull()
			DispatchQueue.main.async { [smoke] in smoke?.pageReported(report) }
			return NSNull()
		case "smoke:system-lock" where smoke != nil:
			DispatchQueue.main.async { [systemLock] in systemLock?() }
			return NSNull()
		#endif
		case "app:recent":
			return troves.recent()
		case "app:openVault":
			let location = try arg(args, 0, String.self)
			guard troves.open(location: location) else { return false }
			afterOpening()
			return true
		case "app:forgetVault":
			troves.forget(location: try arg(args, 0, String.self))
			return NSNull()
		case "app:showItemInFolder":
			// The Files app, at the folder (a note's own folder for a note). Nothing happens where Files cannot go.
			guard let fs = troves.fs else { return NSNull() }
			let url = try fs.resolve(args.first)
			let folder = TroveFS.isFolder(url.path) ? url : url.deletingLastPathComponent()
			if let files = Self.filesURL(for: folder) { showInFiles?(files) }
			return NSNull()
		case "app:coverInBackground":
			coverInBackground = try arg(args, 0, Bool.self)
			return NSNull()
		case "app:themeChrome":
			let bg = try arg(args, 0, String.self)
			let darkTop = try arg(args, 1, Bool.self)
			onThemeChrome?(bg, darkTop)
			return NSNull()
		case "app:openExample":
			let location = try troves.openExample()
			afterOpening()
			return location
		case "lock:key" where troves.fs == nil:
			return NSNull() // no trove, no key to keep
		case let c where c.hasPrefix("fs:") || c.hasPrefix("lock:"):
			return try fsAnswer(c, args)
		case "app:getConfig":
			return config()
		case "app:setConfig":
			let patch = try arg(args, 0, [String: Any].self)
			// Only the app-wide settings the page keeps here.
			let refused = patch.keys.filter { !Self.pageSettings.contains($0) }.sorted()
			guard refused.isEmpty else { throw BridgeError("Not a setting the page can change: \(refused.joined(separator: ", "))") }
			var c = config()
			c.merge(patch) { _, new in new }
			guard JSONSerialization.isValidJSONObject(c) else { throw BridgeError("Settings must be JSON") }
			defaults.set(try JSONSerialization.data(withJSONObject: c), forKey: Self.configKey)
			return NSNull()
		case "spell:dictionary":
			let lang = try arg(args, 0, String.self)
			guard Self.dictionaryLanguages.contains(lang) else { return NSNull() }
			let dir = root.appendingPathComponent("dictionaries").appendingPathComponent(lang)
			guard let aff = try? String(contentsOf: dir.appendingPathComponent("index.aff"), encoding: .utf8),
				let dic = try? String(contentsOf: dir.appendingPathComponent("index.dic"), encoding: .utf8) else { return NSNull() }
			return ["aff": aff, "dic": dic]
		case "app:notices":
			return (try? String(contentsOf: root.appendingPathComponent("THIRD_PARTY_NOTICES.txt"), encoding: .utf8)) ?? ""
		case "plugins:list":
			return pluginList()
		case "pdf:asset":
			let kind = try arg(args, 0, String.self), name = try arg(args, 1, String.self)
			guard Self.pdfKinds.contains(kind), name.range(of: "^[A-Za-z0-9][A-Za-z0-9._-]*$", options: .regularExpression) != nil else { throw BridgeError("Not a PDF asset") }
			guard let data = try? Data(contentsOf: root.appendingPathComponent("pdfjs").appendingPathComponent(kind).appendingPathComponent(name)) else { throw BridgeError("No such PDF asset") }
			return data.base64EncodedString()
		case "clipboard:readText":
			return clipboard.text ?? ""
		case "clipboard:writeText":
			clipboard.text = try arg(args, 0, String.self)
			return NSNull()
		case "app:quit-ready":
			onQuitReady?(try arg(args, 0, String.self))
			return NSNull()
		default:
			throw BridgeError("Unknown channel: \(channel)")
		}
	}

	/**
	 * Answer a channel that shows something first (Channels.later), on the main thread. app:chooseVault: the folder
	 * picker; the folder becomes the open trove, a new Generic one or one from a template gets the planks the page
	 * sent (written only if it has none) and a template's folders, and the page reloads. Answers false if the picker was cancelled.
	 */
	func answerLater(_ channel: String, _ args: [Any], _ reply: @escaping (Result<Any, Error>) -> Void) {
		switch channel {
		case "app:printToPdf": printLater(args, reply)
		case "app:shareFile": shareLater(args, reply)
		case "app:chooseVault": chooseLater(args, reply)
		#if DEBUG
		case "smoke:capture": captureLater(args, reply)
		#endif
		default: reply(.failure(BridgeError("Unknown channel: \(channel)")))
		}
	}

	/** app:printToPdf(html, { pageSize, landscape }): the PDF, as base64 (as pdf:asset). */
	private func printLater(_ args: [Any], _ reply: @escaping (Result<Any, Error>) -> Void) {
		guard let html = args.first as? String, !html.isEmpty, html.utf8.count <= Self.maxPrintHTML else { reply(.failure(BridgeError("Nothing to print"))); return }
		let options = args.count > 1 ? args[1] as? [String: Any] : nil
		let size = options?["pageSize"] as? String
		guard let printPDF else { reply(.failure(BridgeError("Printing is not available"))); return }
		printPDF(html, size.flatMap { Printer.sizes[$0] != nil ? $0 : nil }, options?["landscape"] as? Bool ?? false) { result in
			reply(result.map { $0.base64EncodedString() })
		}
	}

	/**
	 * app:shareFile(path): the share sheet, with a copy of the trove file (read under coordination), so the app
	 * it goes to needs no access to the trove. A folder (an export with its attachments) goes as a zip, which Mail and
	 * Messages take. The copy is removed when the sheet closes.
	 */
	private func shareLater(_ args: [Any], _ reply: @escaping (Result<Any, Error>) -> Void) {
		guard let fs = troves.fs else { reply(.failure(BridgeError("No trove is open"))); return }
		guard let shareFile else { reply(.failure(BridgeError("Sharing is not available"))); return }
		do {
			let url = try fs.resolve(args.first)
			guard let path = args.first as? String, !path.isEmpty, !path.split(separator: "/").contains(where: { $0.hasPrefix(".") }) else { throw BridgeError("That file cannot be shared") }
			let folder = FileManager.default.temporaryDirectory.appendingPathComponent("Share-\(UUID().uuidString)", isDirectory: true)
			try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
			let share = { (copy: URL) in
				shareFile(copy) {
					try? FileManager.default.removeItem(at: folder)
					reply(.success(NSNull()))
				}
			}
			if TroveFS.isFolder(url.path) {
				let copy = folder.appendingPathComponent("\(url.lastPathComponent).zip")
				DispatchQueue.global(qos: .userInitiated).async {
					let made = Result { try Self.zip(url, to: copy) }
					DispatchQueue.main.async {
						switch made {
						case .success: share(copy)
						case .failure(let error):
							try? FileManager.default.removeItem(at: folder)
							reply(.failure(error))
						}
					}
				}
				return
			}
			let copy = folder.appendingPathComponent(url.lastPathComponent)
			do { try fs.readBinary(path).write(to: copy, options: .atomic) } catch {
				try? FileManager.default.removeItem(at: folder)
				throw error
			}
			share(copy)
		} catch {
			reply(.failure(error))
		}
	}

	/** A zip of `folder` at `copy`, made by the system as it does for an upload. */
	static func zip(_ folder: URL, to copy: URL) throws {
		var refused: NSError?
		var failed: Error?
		NSFileCoordinator().coordinate(readingItemAt: folder, options: .forUploading, error: &refused) { made in
			do { try FileManager.default.copyItem(at: made, to: copy) } catch { failed = error }
		}
		if let error = refused ?? failed { throw error }
	}

	#if DEBUG
	/** smoke:capture(name): the page as `name`.png in the run's screenshot folder; answers with its path. */
	private func captureLater(_ args: [Any], _ reply: @escaping (Result<Any, Error>) -> Void) {
		guard let folder = smoke?.shotsFolder, let capture else { reply(.failure(BridgeError("Not a screenshot run"))); return }
		guard let name = args.first as? String, name.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else { reply(.failure(BridgeError("Not a screenshot name"))); return }
		capture { png in
			guard let png else { reply(.failure(BridgeError("The capture failed"))); return }
			let file = folder.appendingPathComponent("\(name).png")
			do { try png.write(to: file); reply(.success(file.path)) } catch { reply(.failure(error)) }
		}
	}
	#endif

	private func chooseLater(_ args: [Any], _ reply: @escaping (Result<Any, Error>) -> Void) {
		let create = args.first as? Bool ?? false
		let planks = args.count > 2 ? args[2] as? String : nil
		let folders = (args.count > 3 ? args[3] as? [String] : nil).map(Self.safeFolders) ?? []
		let welcome = args.count > 4 ? args[4] as? String : nil
		let start = StartFiles(plugins: args.count > 5 ? args[5] as? String : nil, workspace: args.count > 6 ? args[6] as? String : nil)
		let extraNotes = Self.safeStarterNotes(args.count > 7 ? args[7] as? [[String: Any]] : nil)
		if let welcome, welcome.utf8.count > Self.maxPlanksJSON {
			reply(.failure(BridgeError("The welcome note for the new trove is too long")))
			return
		}
		if extraNotes.contains(where: { $0.content.utf8.count > Self.maxPlanksJSON }) {
			reply(.failure(BridgeError("A starter note for the new trove is too long")))
			return
		}
		for file in [start.plugins, start.workspace] {
			if let file, file.utf8.count > Self.maxPlanksJSON || (try? JSONSerialization.jsonObject(with: Data(file.utf8))) == nil {
				reply(.failure(BridgeError("The settings for the new trove are not valid")))
				return
			}
		}
		if let planks, planks.utf8.count > Self.maxPlanksJSON || (try? JSONSerialization.jsonObject(with: Data(planks.utf8))) == nil {
			reply(.failure(BridgeError("The planks for the new trove are not valid")))
			return
		}
		// A new trove goes in the app's iCloud folder ("iCloud Drive › Ragstone"), on every device signed in to the
		// same iCloud, unless the person chooses another folder; without iCloud, the picker as before.
		if create, let askNewTrove, troves.canUseCloud {
			askNewTrove { [weak self] choice in
				guard let self else { return }
				switch choice {
				case .cancelled: reply(.success(false))
				case .elsewhere: self.pickFolder(create: create, planks: planks, folders: folders, welcome: welcome, extraNotes: extraNotes, start: start, reply)
				case .inCloud(let name):
					do {
						try self.troves.createInCloud(name: name)
						try self.startNewTrove(planks: planks, folders: folders)
						try self.writeStart(start, welcomed: self.writeWelcome(welcome, extraNotes: extraNotes))
						reply(.success(true))
						self.afterOpening()
					} catch {
						reply(.failure(error))
					}
				}
			}
			return
		}
		pickFolder(create: create, planks: planks, folders: folders, welcome: welcome, extraNotes: extraNotes, start: start, reply)
	}

	/** The folder picker: the folder becomes the open trove (a new one gets its planks and folders; a fresh plain folder gets Generic planks). */
	private func pickFolder(create: Bool, planks: String?, folders: [String], welcome: String?, extraNotes: [(name: String, content: String)], start: StartFiles, _ reply: @escaping (Result<Any, Error>) -> Void) {
		guard let chooseFolder else { reply(.failure(BridgeError("The folder picker is not available"))); return }
		chooseFolder { [weak self] url in
			guard let self, let url else { reply(.success(false)); return }
			do {
				try self.troves.add(folder: url)
				if create { try self.startNewTrove(planks: planks, folders: folders); try self.writeStart(start, welcomed: self.writeWelcome(welcome, extraNotes: extraNotes)) }
				else { try self.startFreshTrove(planks: planks) }
				reply(.success(true))
				self.afterOpening()
			} catch {
				reply(.failure(error))
			}
		}
	}

	/** A new trove's planks (only if it has none) and a template's folders, made inside it only (fs refuses others). */
	private func startNewTrove(planks: String?, folders: [String]) throws {
		guard let planks, let fs = troves.fs, !(try fs.exists(".ragstone/planks.json")) else { return }
		try fs.write(".ragstone/planks.json", Data(planks.utf8))
		for folder in folders where !(try fs.exists(folder)) { try fs.mkdir(folder) }
	}

	/** A new trove's welcome note and any extra starter notes (when it has no notes at the top); never over a file. Whether any note was written. */
	@discardableResult
	private func writeWelcome(_ welcome: String?, extraNotes: [(name: String, content: String)] = []) throws -> Bool {
		guard let fs = troves.fs, welcome != nil || !extraNotes.isEmpty else { return false }
		if try fs.list("").files.contains(where: { $0.lowercased().hasSuffix(".md") }) { return false }
		var wrote = false
		if let welcome, !(try fs.exists("Welcome.md")) {
			_ = try fs.write("Welcome.md", Data(welcome.utf8))
			wrote = true
		}
		for note in extraNotes where !(try fs.exists(note.name)) {
			_ = try fs.write(note.name, Data(note.content.utf8))
			wrote = true
		}
		return wrote
	}

	/** Top-level Markdown starter notes safe to write into a new trove (single filename, ending in .md, not hidden). */
	static func safeStarterNotes(_ raw: [[String: Any]]?) -> [(name: String, content: String)] {
		guard let raw else { return [] }
		var out: [(name: String, content: String)] = []
		var seen: Set<String> = []
		for item in raw.prefix(10) {
			guard let name = item["name"] as? String, let content = item["content"] as? String else { continue }
			let lower = name.lowercased()
			guard !name.isEmpty, name.count <= 200, lower.hasSuffix(".md"), !name.hasPrefix("."),
				!name.contains("/"), !name.contains("\\"), !name.contains(":"), !name.contains("\0"),
				!seen.contains(lower) else { continue }
			seen.insert(lower)
			out.append((name: name, content: content))
		}
		return out
	}

	/** Files a new trove starts with, from the page: the plugins turned on (Generic), and the layout that opens the welcome note. */
	struct StartFiles { let plugins: String?; let workspace: String? }

	/** A new trove's starting plugins, and its layout when its welcome note was written; never over files already there. */
	private func writeStart(_ start: StartFiles, welcomed: Bool) throws {
		guard let fs = troves.fs else { return }
		let none = { (name: String) throws -> Bool in try !fs.exists(".ragstone/\(name)") }
		if let plugins = start.plugins, try none("plugins.json") { _ = try fs.write(".ragstone/plugins.json", Data(plugins.utf8)) }
		if welcomed, let workspace = start.workspace, try none("workspace.json") { _ = try fs.write(".ragstone/workspace.json", Data(workspace.utf8)) }
	}

	/** Opening an existing plain folder for the first time (no .ragstone yet): start it with Generic planks. */
	private func startFreshTrove(planks: String?) throws {
		guard let planks, let fs = troves.fs, !(try fs.exists(".ragstone")) else { return }
		try fs.write(".ragstone/planks.json", Data(planks.utf8))
	}

	/** A template's folders that are safe to make: relative, no hidden, "." or ".." parts (as safeFolders on the page). */
	static func safeFolders(_ list: [String]) -> [String] {
		var out: [String] = []
		for f in list.prefix(100) {
			let p = f.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
			let parts = p.split(separator: "/", omittingEmptySubsequences: false)
			guard !p.isEmpty, !f.hasPrefix("/"), p.count <= 500, !p.contains("\\"), !p.contains(":"),
				parts.allSatisfy({ !$0.trimmingCharacters(in: .whitespaces).isEmpty && !$0.hasPrefix(".") }), !out.contains(p) else { continue }
			out.append(p)
		}
		return out
	}

	/** The Files app's address for a folder on this device: shareddocuments:// and its path. */
	static func filesURL(for folder: URL) -> URL? {
		var c = URLComponents()
		c.scheme = "shareddocuments"
		c.host = "" // shareddocuments:///path, as Files expects
		c.path = folder.standardizedFileURL.path
		return c.url
	}

	/** Another trove is open: reload the page so it starts again with it (as desktop reloads the window). */
	private func afterOpening() {
		guard let reload else { return }
		DispatchQueue.main.async(execute: reload)
	}

	/** The fs:* and lock:* channels, on the open trove (the desktop's IPC; bytes as base64). */
	private func fsAnswer(_ channel: String, _ args: [Any]) throws -> Any {
		guard let fs = troves.fs else { throw BridgeError("No trove is open") }
		let path: Any? = args.first
		let second: Any? = args.count > 1 ? args[1] : nil
		func text(_ v: Any?) throws -> Data {
			guard let s = v as? String else { throw BridgeError("Argument 2 has the wrong type") }
			return Data(s.utf8)
		}
		switch channel {
		case "fs:tree":
			return try fs.tree(path).map { e -> [String: Any] in var j = e.stat.json; j["path"] = e.path; return j }
		case "fs:stat":
			return try fs.stat(path)?.json ?? NSNull()
		case "fs:exists":
			return try fs.exists(path)
		case "fs:read":
			return try fs.read(path)
		case "fs:readBinary":
			return try fs.readBinary(path).base64EncodedString()
		case "fs:write":
			return try fs.write(path, try text(second)).json
		case "fs:writeBinary":
			guard let b64 = second as? String, let data = Data(base64Encoded: b64) else { throw BridgeError("Argument 2 has the wrong type") }
			return try (args.count > 2 && args[2] as? Bool == true ? fs.writeLocked(path, data) : fs.write(path, data)).json
		case "fs:append":
			return try fs.append(path, try text(second)).json
		case "lock:key":
			if let b64 = path as? String {
				guard let key = Data(base64Encoded: b64), key.count == 32 else { throw BridgeError("Not a key") }
				fs.fileKey = key
			} else {
				fs.fileKey = nil
			}
			return NSNull()
		case "lock:file":
			return try fs.lock(path, settled: second as? Bool ?? false)?.json ?? NSNull()
		case "lock:open":
			return try fs.unlock(path).json
		case "lock:which":
			return fs.locked(among: path as? [String] ?? [])
		case "fs:mkdir":
			try fs.mkdir(path)
			return NSNull()
		case "fs:list":
			let l = try fs.list(path)
			return ["files": l.files, "folders": l.folders]
		case "fs:remove":
			try fs.remove(path)
			return NSNull()
		case "fs:rmdir":
			try fs.rmdir(path, recursive: second as? Bool ?? false)
			return NSNull()
		case "fs:rename":
			try fs.rename(path, second)
			return NSNull()
		case "fs:copy":
			try fs.copy(path, second)
			return NSNull()
		case "fs:trash":
			return try fs.trash(path)
		case "fs:conflicts":
			return try fs.conflicts().map(\.json)
		case "fs:readConflict":
			return try fs.readConflict(path)
		case "fs:resolveConflict":
			guard let keep = second as? String else { throw BridgeError("Argument 2 has the wrong type") }
			try fs.resolveConflict(path, keep: keep, copyPath: args.count > 2 ? args[2] : nil)
			return NSNull()
		default:
			throw BridgeError("Unknown channel: \(channel)")
		}
	}

	private func arg<T>(_ args: [Any], _ i: Int, _: T.Type) throws -> T {
		guard i < args.count, let v = args[i] as? T else { throw BridgeError("Argument \(i + 1) has the wrong type") }
		return v
	}

	private func config() -> [String: Any] {
		guard let data = defaults.data(forKey: Self.configKey),
			let c = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [:] }
		return c
	}

	/**
	 * The built-in plugins, the only ones that run here: a trove's own are never listed or served, so there is no
	 * restricted mode to turn off as there is on desktop. They are each folder in plugins/ with a manifest that has an id
	 * and a main.js.
	 */
	private func pluginList() -> [[String: Any]] {
		let dir = root.appendingPathComponent("plugins", isDirectory: true)
		let names = ((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).sorted()
		var out: [[String: Any]] = []
		var seen = Set<String>()
		for name in names {
			let d = dir.appendingPathComponent(name)
			guard let data = try? Data(contentsOf: d.appendingPathComponent("manifest.json")),
				let manifest = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
				let id = manifest["id"] as? String, !seen.contains(id),
				FileManager.default.fileExists(atPath: d.appendingPathComponent("main.js").path) else { continue }
			seen.insert(id)
			out.append(["manifest": manifest, "source": "builtin", "hasStyles": FileManager.default.fileExists(atPath: d.appendingPathComponent("styles.css").path)])
		}
		return out
	}
}
