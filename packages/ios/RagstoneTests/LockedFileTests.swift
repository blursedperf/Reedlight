import XCTest
@testable import Ragstone

/** Locked attachments: the desktop's format, on disk and as served (docs/jetty/locking.md). */
final class LockedFileTests: XCTestCase {
	private var root: URL!
	private var fs: TroveFS!
	private let key = Data(repeating: 7, count: 32)
	private let piece = 64 * 1024

	override func setUpWithError() throws {
		root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
		fs = try TroveFS(root: root)
		fs.fileKey = key
	}

	override func tearDownWithError() throws { try? FileManager.default.removeItem(at: root) }

	private func bytes(_ n: Int) -> Data { Data((0..<n).map { _ in UInt8.random(in: 0...255) }) }
	private func disk(_ rel: String) throws -> Data { try Data(contentsOf: root.appendingPathComponent(rel)) }

	/** The same file as in packages/app/test/locked-files.test.ts. */
	func testTheDesktopsFormat() throws {
		let desktop = "UkFHU1RPTkUtTE9DS0VELTEKAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQHl7ZRqwf2R6Rjm2kKs2iRCwm3LA4n0SbB5ik7SbhxlkQ=="
		XCTAssertEqual(try LockedFile.lock(Data("The duty of care".utf8), key: key, salt: Data(repeating: 1, count: 32)).base64EncodedString(), desktop)
		XCTAssertEqual(try LockedFile.open(Data(base64Encoded: desktop)!, key: key), Data("The duty of care".utf8))
	}

	func testFilesComeBackTheSame() throws {
		for size in [0, 1, piece - 1, piece, piece + 1, piece * 3 + 9] {
			let data = bytes(size)
			_ = try fs.write("a.pdf", data)
			XCTAssertNotNil(try fs.lock("a.pdf", settled: false))
			XCTAssertEqual(fs.locked(among: ["a.pdf", "missing.pdf"]), ["a.pdf"])
			XCTAssertNotEqual(try disk("a.pdf"), data)
			XCTAssertEqual(try fs.readBinary("a.pdf"), data)
			try fs.copy("a.pdf", "copy.pdf")
			XCTAssertEqual(try disk("copy.pdf"), try disk("a.pdf"), "a copy stays locked")
			_ = try fs.unlock("a.pdf")
			XCTAssertEqual(try disk("a.pdf"), data)
			_ = try fs.writeLocked("b.pdf", data)
			XCTAssertEqual(try fs.readBinary("b.pdf"), data)
		}
		XCTAssertEqual(try fs.list("").files.sorted(), ["a.pdf", "b.pdf", "copy.pdf"], "nothing left behind")
	}

	func testRefusedWithoutTheKeyOrWhenChanged() throws {
		_ = try fs.writeLocked("a.pdf", bytes(piece * 2))
		fs.fileKey = nil
		XCTAssertThrowsError(try fs.readBinary("a.pdf")) { XCTAssertEqual(($0 as? TroveError)?.code, "locked") }
		XCTAssertThrowsError(try fs.lock("a.pdf", settled: false))
		fs.fileKey = Data(repeating: 8, count: 32)
		XCTAssertThrowsError(try fs.readBinary("a.pdf"))
		fs.fileKey = key
		var changed = try disk("a.pdf")
		changed[piece] ^= 1
		try changed.write(to: root.appendingPathComponent("a.pdf"))
		XCTAssertThrowsError(try fs.unlock("a.pdf"))
		XCTAssertEqual(try disk("a.pdf"), changed, "a damaged file is left as it is")
		try changed.prefix(50 + piece + 16).write(to: root.appendingPathComponent("cut.pdf"))
		XCTAssertThrowsError(try fs.readBinary("cut.pdf"))
	}

	func testAFileJustPutThereWaits() throws {
		try Data("half".utf8).write(to: root.appendingPathComponent("new.mp4"))
		XCTAssertNil(try fs.lock("new.mp4", settled: true))
		XCTAssertEqual(try disk("new.mp4"), Data("half".utf8))
	}

	func testRangesAreServedWhileUnlocked() throws {
		let data = bytes(piece * 2 + 100)
		_ = try fs.writeLocked("a.mp4", data)
		let files = AppFiles(root: root, vault: { [fs] in fs })
		let url = URL(string: "ragstone://app/vault/a.mp4")!
		for r in [0..<1, 10..<(piece + 11), piece..<(piece + 1), (piece - 1)..<(piece * 2 + 1), (piece * 2 + 5)..<(piece * 2 + 100)] {
			let answer = files.answer(for: url, range: "bytes=\(r.lowerBound)-\(r.upperBound - 1)")
			XCTAssertEqual(answer.status, 206)
			XCTAssertEqual(answer.headers["Content-Range"], "bytes \(r.lowerBound)-\(r.upperBound - 1)/\(data.count)")
			var got = Data()
			let handle = try FileHandle(forReadingFrom: root.appendingPathComponent("a.mp4"))
			try LockedFile.read(handle, key: XCTUnwrap(answer.key), bytes: XCTUnwrap(answer.bytes)) { got.append($0); return true }
			XCTAssertEqual(got, data[r])
		}
		fs.fileKey = nil
		XCTAssertEqual(files.answer(for: url).status, 403)
	}
}
