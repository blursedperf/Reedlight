import CryptoKit
import Foundation

/**
 * Locked attachments on disk, in the desktop app's format (packages/app/src/main/locked-files.ts, which describes it):
 * a line that marks the file, a salt, then each 64 KiB sealed with AES-256-GCM. Files are read and written a piece at
 * a time, so a recording of any size is locked, and played from any point, without being held in memory whole.
 */
enum LockedFile {
	private static let magic = Data("RAGSTONE-LOCKED-1\n".utf8)
	private static let saltSize = 32
	private static let header = magic.count + saltSize
	private static let piece = 64 * 1024
	private static let tag = 16
	private static let sealedPiece = piece + tag

	private static let damaged = TroveError("This encrypted file cannot be opened with this trove's key, or it was changed outside Ragstone.")

	static func isLocked(_ data: Data) -> Bool { data.starts(with: magic) }

	static func isLocked(at url: URL) -> Bool {
		guard let handle = try? FileHandle(forReadingFrom: url) else { return false }
		defer { try? handle.close() }
		return (try? handle.read(upToCount: magic.count)) == magic
	}

	/** How many pieces a locked file of `size` bytes has, and the size of the file inside it. */
	static func measure(_ size: Int) throws -> (pieces: Int, plain: Int) {
		let body = size - header
		guard body >= tag else { throw damaged }
		let pieces = (body + sealedPiece - 1) / sealedPiece
		let last = body - (pieces - 1) * sealedPiece
		guard last > tag || (last == tag && pieces == 1) else { throw damaged }
		return (pieces, body - pieces * tag)
	}

	private static func fileKey(_ key: Data, _ salt: Data) -> SymmetricKey {
		HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: key), salt: salt, info: Data("ragstone-attachment-v1".utf8), outputByteCount: 32)
	}

	private static func nonce(_ i: Int, last: Bool) throws -> AES.GCM.Nonce {
		var n = Data(count: 7)
		withUnsafeBytes(of: UInt32(i).bigEndian) { n.append(contentsOf: $0) }
		n.append(last ? 1 : 0)
		return try AES.GCM.Nonce(data: n)
	}

	private static func seal(_ plain: Data, _ key: SymmetricKey, _ i: Int, last: Bool) throws -> Data {
		let box = try AES.GCM.seal(plain, using: key, nonce: nonce(i, last: last))
		return box.ciphertext + box.tag
	}

	private static func open(_ sealed: Data, _ key: SymmetricKey, _ i: Int, last: Bool) throws -> Data {
		guard sealed.count >= tag else { throw damaged }
		let box = try AES.GCM.SealedBox(nonce: nonce(i, last: last), ciphertext: sealed.dropLast(tag), tag: sealed.suffix(tag))
		guard let plain = try? AES.GCM.open(box, using: key) else { throw damaged }
		return plain
	}

	/** Exactly `count` bytes, or fewer at the end of the file. */
	private static func read(_ handle: FileHandle, _ count: Int) throws -> Data {
		var out = Data()
		while out.count < count, let more = try handle.read(upToCount: count - out.count), !more.isEmpty { out.append(more) }
		return out
	}

	/** `data` as a locked file. */
	static func lock(_ data: Data, key: Data, salt: Data? = nil) throws -> Data {
		let salt = salt ?? SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
		let own = fileKey(key, salt)
		var out = magic + salt
		let pieces = max(1, (data.count + piece - 1) / piece)
		for i in 0..<pieces {
			let from = data.startIndex + i * piece
			out.append(try seal(data[from..<min(from + piece, data.endIndex)], own, i, last: i == pieces - 1))
		}
		return out
	}

	/** The file inside locked bytes. */
	static func open(_ data: Data, key: Data) throws -> Data {
		let (pieces, plain) = try measure(data.count)
		let own = fileKey(key, data.dropFirst(magic.count).prefix(saltSize))
		var out = Data(capacity: plain)
		for i in 0..<pieces {
			let from = data.startIndex + header + i * sealedPiece
			out.append(try open(data[from..<min(from + sealedPiece, data.endIndex)], own, i, last: i == pieces - 1))
		}
		return out
	}

	/** Lock the whole of one open file into another. */
	static func lock(from: FileHandle, to: FileHandle, key: Data) throws {
		let size = Int(try from.seekToEnd())
		try from.seek(toOffset: 0)
		let salt = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
		let own = fileKey(key, salt)
		try to.write(contentsOf: magic + salt)
		let pieces = max(1, (size + piece - 1) / piece)
		for i in 0..<pieces {
			try autoreleasepool {
				let want = min(piece, size - i * piece)
				let plain = try read(from, want)
				guard plain.count == want else { throw TroveError("The file was changed by another app. Try again in a moment.") }
				try to.write(contentsOf: try seal(plain, own, i, last: i == pieces - 1))
			}
		}
	}

	/** Open the whole of a locked file into another. */
	static func unlock(from: FileHandle, to: FileHandle, key: Data) throws {
		try read(from, key: key, bytes: 0..<Int.max) { try to.write(contentsOf: $0); return true }
	}

	/** The bytes `bytes` of the file inside an open locked one, a piece at a time, until `each` answers false. */
	static func read(_ handle: FileHandle, key: Data, bytes: Range<Int>, _ each: (Data) throws -> Bool) throws {
		let size = Int(try handle.seekToEnd())
		let (pieces, plain) = try measure(size)
		try handle.seek(toOffset: UInt64(magic.count))
		let own = fileKey(key, try read(handle, saltSize))
		let end = min(bytes.upperBound, plain)
		// An empty file still has its one piece checked.
		guard bytes.lowerBound < end || plain == 0 else { return }
		var i = bytes.lowerBound / piece
		try handle.seek(toOffset: UInt64(header + i * sealedPiece))
		var more = true
		while more && i < pieces && (i * piece < end || plain == 0) {
			try autoreleasepool {
				let data = try open(try read(handle, sealedPiece), own, i, last: i == pieces - 1)
				let at = i * piece
				more = try each(Data(data.dropFirst(max(0, bytes.lowerBound - at)).prefix(max(0, end - max(at, bytes.lowerBound)))))
			}
			i += 1
		}
	}
}
