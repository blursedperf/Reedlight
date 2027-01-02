import WebKit
import XCTest
@testable import Ragstone

/** ragstone://app/: routes, path checks and headers (docs/mobile/decisions.md §3). */
final class AppFilesTests: XCTestCase {
	private var root: URL!
	private var outside: URL!

	override func setUpWithError() throws {
		let tmp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		root = tmp.appendingPathComponent("app")
		outside = tmp.appendingPathComponent("outside")
		try write("renderer/csp.txt", "default-src 'none'\n")
		try write("renderer/pdf/worker-csp.txt", "default-src 'none'; connect-src 'none'\n")
		try write("renderer/pdf/worker.js", "w")
		try write("renderer/index.html", "<!DOCTYPE html>")
		try write("renderer/renderer.js", "1")
		try write("renderer/fonts/a.woff2", "f")
		try write("plugins/tasks/main.js", "p")
		try write("plugins/tasks/notes.txt", "n")
		try write("example-trove/pics/cat.png", "png")
		try write("example-trove/Welcome.md", "# Hi")
		try FileManager.default.createDirectory(at: outside, withIntermediateDirectories: true)
		try "secret".write(to: outside.appendingPathComponent("secret.png"), atomically: true, encoding: .utf8)
		try FileManager.default.createSymbolicLink(at: root.appendingPathComponent("renderer/escape"), withDestinationURL: outside)
		try FileManager.default.createSymbolicLink(at: root.appendingPathComponent("example-trove/escape"), withDestinationURL: outside)
	}

	override func tearDownWithError() throws {
		try? FileManager.default.removeItem(at: root.deletingLastPathComponent())
	}

	private func write(_ rel: String, _ text: String) throws {
		let url = root.appendingPathComponent(rel)
		try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
		try text.write(to: url, atomically: true, encoding: .utf8)
	}

	private func answer(_ url: String) -> AppFiles.Answer {
		let trove = try? TroveFS(root: root.appendingPathComponent("example-trove"))
		return AppFiles(root: root, vault: { trove }).answer(for: URL(string: url)!)
	}

	func testIndexCarriesTheCSP() {
		for url in ["ragstone://app/", "ragstone://app/index.html", "ragstone://app"] {
			let a = answer(url)
			XCTAssertEqual(a.status, 200, url)
			XCTAssertEqual(a.headers["Content-Security-Policy"], "default-src 'none'", url)
			XCTAssertEqual(a.headers["Content-Type"], "text/html; charset=utf-8")
			XCTAssertEqual(a.file?.lastPathComponent, "index.html")
		}
	}

	func testTheBuiltPageDoesNotZoomInOnFields() throws {
		// The page in the app bundle (npm run build -w @ragstone/ios): iOS zooms in on a tapped field with text under
		// 16px unless the page says not to, and a zoomed page pans sideways.
		let page = try XCTUnwrap(Bundle.main.url(forResource: "app", withExtension: nil)?.appendingPathComponent("renderer/index.html"))
		let html = try String(contentsOf: page, encoding: .utf8)
		XCTAssertTrue(html.contains(#"<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">"#), html.prefix(300).description)
	}

	func testIndexIsNotServedWithoutACSP() throws {
		try "  \n".write(to: root.appendingPathComponent("renderer/csp.txt"), atomically: true, encoding: .utf8)
		XCTAssertNil(answer("ragstone://app/index.html").file)
		XCTAssertNotEqual(answer("ragstone://app/index.html").status, 200)
	}

	func testThePDFWorkerCarriesItsOwnCSP() throws {
		for url in ["ragstone://app/pdf/worker.js", "ragstone://app/pdf/worker.js?x"] {
			XCTAssertEqual(answer(url).status, 200, url)
			XCTAssertEqual(answer(url).headers["Content-Security-Policy"], "default-src 'none'; connect-src 'none'", url)
		}
		try FileManager.default.removeItem(at: root.appendingPathComponent("renderer/pdf/worker-csp.txt"))
		XCTAssertNil(answer("ragstone://app/pdf/worker.js").file, "never without its policy")
	}

	func testRendererFilesHaveTypesAndNoSniff() {
		let a = answer("ragstone://app/renderer.js")
		XCTAssertEqual(a.status, 200)
		XCTAssertEqual(a.headers["Content-Type"], "text/javascript; charset=utf-8")
		XCTAssertEqual(a.headers["X-Content-Type-Options"], "nosniff")
		XCTAssertEqual(a.headers["Cache-Control"], "no-store")
		XCTAssertEqual(answer("ragstone://app/fonts/a.woff2").headers["Content-Type"], "font/woff2")
		XCTAssertEqual(answer("ragstone://app/missing.js").status, 404)
		XCTAssertEqual(answer("ragstone://app/fonts").status, 404, "a folder is not a file")
	}

	func testOnlyTheAppHost() {
		XCTAssertEqual(answer("ragstone://other/index.html").status, 404)
		XCTAssertEqual(answer("https://app/index.html").status, 404)
	}

	func testUnsafePathsAreRefused() {
		for url in [
			"ragstone://app/../outside/secret.png", "ragstone://app/%2e%2e/outside/secret.png", "ragstone://app/fonts/%2E%2E/%2E%2E/x",
			"ragstone://app/a%00.js", "ragstone://app/a%5Cb.js", "ragstone://app/a%2Fb.js", "ragstone://app//renderer.js",
			"ragstone://app/./renderer.js", "ragstone://app/vault/../csp.txt", "ragstone://app/vault/pics/%2e%2e/%2e%2e/renderer/renderer.js",
		] {
			XCTAssertEqual(answer(url).status, 403, url)
			XCTAssertNil(answer(url).file, url)
		}
	}

	func testSymlinksOutOfTheRootAreRefused() {
		XCTAssertEqual(answer("ragstone://app/escape/secret.png").status, 403)
		XCTAssertEqual(answer("ragstone://app/vault/escape/secret.png").status, 403)
	}

	func testPluginsOnlyServeTheirThreeFiles() {
		XCTAssertEqual(answer("ragstone://app/plugins/tasks/main.js").status, 200)
		XCTAssertEqual(answer("ragstone://app/plugins/tasks/styles.css").status, 404)
		XCTAssertEqual(answer("ragstone://app/plugins/tasks/notes.txt").status, 403)
		XCTAssertEqual(answer("ragstone://app/plugins/-bad/main.js").status, 403)
		XCTAssertEqual(answer("ragstone://app/plugins/tasks").status, 404)
	}

	func testVaultServesOnlyMediaTypes() {
		let a = answer("ragstone://app/vault/pics/cat.png")
		XCTAssertEqual(a.status, 200)
		XCTAssertEqual(a.headers["Content-Type"], "image/png")
		XCTAssertEqual(a.file?.lastPathComponent, "cat.png")
		XCTAssertEqual(answer("ragstone://app/vault/Welcome.md").status, 403)
		XCTAssertEqual(answer("ragstone://app/vault/").status, 403)
		XCTAssertEqual(answer("ragstone://app/vault/pics/dog.png").status, 404)
		XCTAssertEqual(AppFiles(root: root).answer(for: URL(string: "ragstone://app/vault/pics/cat.png")!).status, 404, "no trove open")
		try? "plist".write(to: root.appendingPathComponent("example-trove/pics/.lecture.mp4.icloud"), atomically: true, encoding: .utf8)
		XCTAssertEqual(answer("ragstone://app/vault/pics/lecture.mp4").status, 404, "not downloaded yet")
	}

	// MARK: Byte ranges (the cases of packages/app/test/vault-files.test.ts)

	func testNoHeaderOrOneItDoesNotHandleMeansTheWholeFile() {
		for h: String? in [nil, "", "items=0-5", "bytes=0-1,5-9", "bytes=-", "bytes=9-3"] {
			XCTAssertEqual(AppFiles.parseRange(h, size: 1000), .whole, String(describing: h))
		}
	}

	func testStartEndOpenEndedAndSuffixRanges() {
		XCTAssertEqual(AppFiles.parseRange("bytes=0-99", size: 1000), .range(start: 0, end: 99))
		XCTAssertEqual(AppFiles.parseRange("bytes=500-", size: 1000), .range(start: 500, end: 999))
		XCTAssertEqual(AppFiles.parseRange("bytes=-100", size: 1000), .range(start: 900, end: 999))
		XCTAssertEqual(AppFiles.parseRange("Bytes = 10 - 20", size: 1000), .range(start: 10, end: 20))
	}

	func testRangesRunningPastTheEndAreClamped() {
		XCTAssertEqual(AppFiles.parseRange("bytes=990-5000", size: 1000), .range(start: 990, end: 999))
		XCTAssertEqual(AppFiles.parseRange("bytes=-5000", size: 1000), .range(start: 0, end: 999))
		XCTAssertEqual(AppFiles.parseRange("bytes=0-99999999999999999999999", size: 1000), .range(start: 0, end: 999))
	}

	func testARangeWhollyOutsideTheFileIsUnsatisfiable() {
		XCTAssertEqual(AppFiles.parseRange("bytes=1000-", size: 1000), .unsatisfiable)
		XCTAssertEqual(AppFiles.parseRange("bytes=-0", size: 1000), .unsatisfiable)
		XCTAssertEqual(AppFiles.parseRange("bytes=0-", size: 0), .unsatisfiable)
		XCTAssertEqual(AppFiles.parseRange("bytes=99999999999999999999999-", size: 1000), .unsatisfiable)
	}

	private func media() throws {
		try Data((0..<256).map { UInt8($0) }).write(to: root.appendingPathComponent("example-trove/pics/Week 3.mp4"))
	}

	private func troveAnswer(_ url: String, method: String = "GET", range: String? = nil) -> AppFiles.Answer {
		let trove = try? TroveFS(root: root.appendingPathComponent("example-trove"))
		return AppFiles(root: root, vault: { trove }).answer(for: URL(string: url)!, method: method, range: range)
	}

	func testTroveMediaIsServedWholeOrByRange() throws {
		try media()
		let whole = troveAnswer("ragstone://app/vault/pics/Week%203.mp4")
		XCTAssertEqual(whole.status, 200)
		XCTAssertEqual(whole.headers["Content-Type"], "video/mp4")
		XCTAssertEqual(whole.headers["Accept-Ranges"], "bytes")
		XCTAssertEqual(whole.headers["Content-Length"], "256")
		XCTAssertEqual(whole.bytes, 0..<256)
		XCTAssertTrue(whole.fromTrove)
		XCTAssertTrue(whole.headers["Content-Security-Policy"]?.contains("sandbox") == true, "never a page that can run anything")

		let part = troveAnswer("ragstone://app/vault/pics/Week%203.mp4", range: "bytes=16-31")
		XCTAssertEqual(part.status, 206)
		XCTAssertEqual(part.headers["Content-Range"], "bytes 16-31/256")
		XCTAssertEqual(part.headers["Content-Length"], "16")
		XCTAssertEqual(part.bytes, 16..<32)

		let past = troveAnswer("ragstone://app/vault/pics/Week%203.mp4", range: "bytes=256-")
		XCTAssertEqual(past.status, 416)
		XCTAssertEqual(past.headers["Content-Range"], "bytes */256")
		XCTAssertNil(past.file)

		let head = troveAnswer("ragstone://app/vault/pics/Week%203.mp4", method: "HEAD")
		XCTAssertEqual(head.status, 200)
		XCTAssertEqual(head.headers["Content-Length"], "256")
		XCTAssertEqual(head.bytes?.isEmpty, true, "headers only")
	}

	func testTheHandlerStreamsTheRangeInPieces() throws {
		try media()
		let trove = try TroveFS(root: root.appendingPathComponent("example-trove"))
		let handler = RagstoneSchemeHandler(files: AppFiles(root: root, vault: { trove }))
		let saved = RagstoneSchemeHandler.chunk
		RagstoneSchemeHandler.chunk = 10
		defer { RagstoneSchemeHandler.chunk = saved }

		var request = URLRequest(url: URL(string: "ragstone://app/vault/pics/Week%203.mp4")!)
		request.setValue("bytes=16-79", forHTTPHeaderField: "Range")
		let task = FakeTask(request)
		handler.webView(WKWebView(), start: task)
		XCTAssertTrue(task.wait())
		XCTAssertEqual(task.response?.statusCode, 206)
		XCTAssertEqual(task.pieces, 7, "64 bytes in pieces of 10")
		XCTAssertEqual(task.body, Data((16..<80).map { UInt8($0) }))
		XCTAssertTrue(task.finished)

		// A stopped task is not answered any more.
		let stopped = FakeTask(URLRequest(url: URL(string: "ragstone://app/vault/pics/Week%203.mp4")!))
		let view = WKWebView()
		handler.webView(view, start: stopped)
		handler.webView(view, stop: stopped)
		RunLoop.main.run(until: Date().addingTimeInterval(0.3))
		XCTAssertFalse(stopped.finished)
	}

	func testPartsAreDecodedOnce() {
		XCTAssertEqual(AppFiles.parts(of: URL(string: "ragstone://app/vault/My%20Notes/a%2520b.png")!), ["vault", "My Notes", "a%20b.png"])
		XCTAssertEqual(AppFiles.parts(of: URL(string: "ragstone://app/")!), [])
	}
}

/** The bridge's channels: argument checks and the bundled files. */
final class ChannelsTests: XCTestCase {
	private final class Clip: TextClipboard { var text: String? }
	private var root: URL!
	private var defaults: UserDefaults!
	private var suite: String!

	override func setUpWithError() throws {
		root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		for (rel, text) in [
			("pdfjs/cmaps/Adobe-Japan1-UCS2.bcmap", "cmap"),
			("dictionaries/en-AU/index.aff", "aff"), ("dictionaries/en-AU/index.dic", "dic"),
			("plugins/tasks/manifest.json", #"{"id":"tasks","name":"Tasks"}"#), ("plugins/tasks/main.js", ""),
			("plugins/broken/manifest.json", "{"), ("plugins/broken/main.js", ""),
			("example-trove/Welcome.md", "# Hi"), ("example-trove/.ragstone/example.json", "{}"),
		] {
			let url = root.appendingPathComponent(rel)
			try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
			try text.write(to: url, atomically: true, encoding: .utf8)
		}
		suite = "ragstone-tests-\(UUID().uuidString)"
		defaults = UserDefaults(suiteName: suite)
	}

	override func tearDownWithError() throws {
		defaults.removePersistentDomain(forName: suite)
		try? FileManager.default.removeItem(at: root)
	}

	private func troves() -> Troves {
		Troves(defaults: defaults, documents: root.appendingPathComponent("Documents"), exampleSource: root.appendingPathComponent("example-trove"), deviceStorage: "On My iPad")
	}

	private func channels(_ troves: Troves? = nil) -> Channels {
		Channels(root: root, defaults: defaults, clipboard: Clip(), formFactor: "tablet", appVersion: "1.2.3", troves: troves ?? self.troves())
	}

	func testUnknownChannelsAndWrongArgumentsAreErrors() {
		let c = channels()
		XCTAssertThrowsError(try c.answer("fs:read", ["Welcome.md"]))
		XCTAssertThrowsError(try c.answer("app:setConfig", ["not an object"]))
		XCTAssertThrowsError(try c.answer("pdf:asset", ["cmaps"]))
		XCTAssertThrowsError(try c.answer("clipboard:writeText", [3]))
	}

	func testPdfAssetsAreCheckedLikeDesktop() throws {
		let c = channels()
		XCTAssertEqual(try c.answer("pdf:asset", ["cmaps", "Adobe-Japan1-UCS2.bcmap"]) as? String, Data("cmap".utf8).base64EncodedString())
		XCTAssertThrowsError(try c.answer("pdf:asset", ["cmaps", "../dictionaries/en-AU/index.aff"]))
		XCTAssertThrowsError(try c.answer("pdf:asset", ["fonts", "x"]))
		XCTAssertThrowsError(try c.answer("pdf:asset", ["cmaps", ".hidden"]))
	}

	func testDictionariesOnlyForTheThreeLanguages() throws {
		let c = channels()
		XCTAssertEqual(try c.answer("spell:dictionary", ["en-AU"]) as? [String: String], ["aff": "aff", "dic": "dic"])
		XCTAssertTrue(try c.answer("spell:dictionary", ["../en-AU"]) is NSNull)
		XCTAssertTrue(try c.answer("spell:dictionary", ["en-GB"]) is NSNull, "listed but not bundled here")
	}

	func testSettingsMergeAndPersist() throws {
		_ = try channels().answer("app:setConfig", [["hotkeys": 1, "troveTemplates": ["c": true]]])
		_ = try channels().answer("app:setConfig", [["hotkeys": 2]])
		let c = try channels().answer("app:getConfig", []) as? [String: Any]
		XCTAssertEqual(c?["hotkeys"] as? Int, 2)
		XCTAssertEqual((c?["troveTemplates"] as? [String: Bool])?["c"], true)
	}

	func testThePageCannotChangeOtherSettingsOrLeaveRestrictedMode() throws {
		let c = channels()
		XCTAssertThrowsError(try c.answer("app:setConfig", [["outsidePlugins": true]]))
		XCTAssertThrowsError(try c.answer("app:setConfig", [["hotkeys": 1, "somethingElse": 2]]))
		XCTAssertNil((try c.answer("app:getConfig", []) as? [String: Any])?["somethingElse"], "a refused patch changes nothing")
		XCTAssertThrowsError(try c.answer("plugins:setRestricted", [false]), "only built-in plugins run here")
		XCTAssertThrowsError(try c.answer("plugins:approve", [["theirs"]]))
	}

	func testPluginsAndExampleFiles() throws {
		let plugins = try channels().answer("plugins:list", []) as? [[String: Any]]
		XCTAssertEqual(plugins?.count, 1)
		XCTAssertEqual((plugins?.first?["manifest"] as? [String: Any])?["id"] as? String, "tasks")
		XCTAssertEqual(plugins?.first?["hasStyles"] as? Bool, false)
		XCTAssertThrowsError(try channels().answer("example:files", []), "Phase 0's in-memory example is gone")
	}

	/** The channel names and arguments nativeFs sends (packages/ios/src/host.ts). */
	func testLockedAttachmentsThroughTheBridge() throws {
		let c = channels()
		XCTAssertTrue(try c.answer("lock:key", [NSNull()]) is NSNull, "with no trove open, as the page starts")
		_ = try c.answer("app:openExample", [])
		let bytes = Data("a picture".utf8).base64EncodedString()
		XCTAssertThrowsError(try c.answer("fs:writeBinary", ["a.png", bytes, true]), "no key yet")
		XCTAssertThrowsError(try c.answer("lock:key", ["c2hvcnQ="]))
		_ = try c.answer("lock:key", [Data(repeating: 7, count: 32).base64EncodedString()])
		_ = try c.answer("fs:writeBinary", ["a.png", bytes, true])
		_ = try c.answer("fs:writeBinary", ["b.png", bytes, false])
		XCTAssertEqual(try c.answer("lock:which", [["a.png", "b.png"]]) as? [String], ["a.png"])
		XCTAssertTrue(try c.answer("lock:file", ["b.png", true]) is NSNull, "only just written")
		XCTAssertNotNil(try c.answer("lock:file", ["b.png", false]) as? [String: Any])
		XCTAssertNotNil(try c.answer("lock:open", ["a.png"]) as? [String: Any])
		XCTAssertEqual(try c.answer("lock:which", [["a.png", "b.png"]]) as? [String], ["b.png"])
		XCTAssertEqual(try c.answer("fs:readBinary", ["b.png"]) as? String, bytes)
		_ = try c.answer("lock:key", [NSNull()])
		XCTAssertThrowsError(try c.answer("fs:readBinary", ["b.png"]))
	}

	func testShowInFolderOpensFilesAtTheFolderOnly() throws {
		let hb = troves()
		let c = channels(hb)
		var opened: [URL] = []
		c.showInFiles = { opened.append($0) }
		_ = try c.answer("app:showItemInFolder", [""]) // nothing open: nothing happens
		XCTAssertTrue(opened.isEmpty)
		_ = try c.answer("app:openExample", [])
		_ = try c.answer("app:showItemInFolder", ["Welcome.md"])
		_ = try c.answer("app:showItemInFolder", [""])
		XCTAssertEqual(opened.map(\.scheme), ["shareddocuments", "shareddocuments"])
		XCTAssertTrue(opened[0].path.hasSuffix("/Documents/Ragstone example"), opened[0].path)
		XCTAssertEqual(opened[0].path, opened[1].path, "a note's folder")
		XCTAssertThrowsError(try c.answer("app:showItemInFolder", ["../../.."]))
		XCTAssertEqual(Channels.filesURL(for: URL(fileURLWithPath: "/var/mobile/My Notes"))?.absoluteString, "shareddocuments:///var/mobile/My%20Notes")
	}

	func testHostInfo() throws {
		let info = try channels().answer("host:info", []) as? [String: Any]
		XCTAssertEqual(info?["platform"] as? String, "ios")
		XCTAssertEqual(info?["formFactor"] as? String, "tablet")
		XCTAssertEqual(info?["appVersion"] as? String, "1.2.3")
		XCTAssertTrue(info?["vault"] is NSNull, "no trove yet: the page shows its welcome")
	}

	func testTheExampleOpensFromDocumentsAndTheFsChannelsUseIt() throws {
		let hb = troves()
		let c = channels(hb)
		var reloaded = 0
		c.reload = { reloaded += 1 }
		XCTAssertThrowsError(try c.answer("fs:read", ["Welcome.md"]), "no trove open")
		XCTAssertEqual(try c.answer("app:openExample", []) as? String, "On My iPad/Ragstone/Ragstone example")
		let exp = expectation(description: "reload")
		DispatchQueue.main.async { exp.fulfill() }
		wait(for: [exp], timeout: 1)
		XCTAssertEqual(reloaded, 1)
		let info = try c.answer("host:info", []) as? [String: Any]
		XCTAssertEqual((info?["vault"] as? [String: String])?["name"], "Ragstone example")

		XCTAssertEqual(try c.answer("fs:read", ["Welcome.md"]) as? String, "# Hi")
		let st = try c.answer("fs:write", ["Notes/New.md", "new"]) as? [String: Any]
		XCTAssertEqual(st?["size"] as? Int, 3)
		XCTAssertEqual((try c.answer("fs:writeBinary", ["b.bin", "AQID"]) as? [String: Any])?["size"] as? Int, 3)
		XCTAssertEqual(try c.answer("fs:readBinary", ["b.bin"]) as? String, "AQID")
		XCTAssertEqual((try c.answer("fs:tree", [""]) as? [[String: Any]])?.compactMap { $0["path"] as? String }, ["Notes", "Notes/New.md", "Welcome.md", "b.bin"])
		XCTAssertEqual((try c.answer("fs:list", [""]) as? [String: [String]])?["folders"], [".ragstone", "Notes"])
		XCTAssertTrue(try c.answer("fs:stat", ["Missing.md"]) is NSNull)
		XCTAssertEqual(try c.answer("fs:exists", ["Notes/New.md"]) as? Bool, true)
		_ = try c.answer("fs:rename", ["Notes/New.md", "Notes/Renamed.md"])
		_ = try c.answer("fs:rmdir", ["Notes", true])
		XCTAssertEqual(try c.answer("fs:exists", ["Notes"]) as? Bool, false)
		XCTAssertThrowsError(try c.answer("fs:read", ["../../escape.md"]))
		XCTAssertThrowsError(try c.answer("fs:write", ["a.md", 3]))
		XCTAssertThrowsError(try c.answer("fs:writeBinary", ["a.bin", "not base64!"]))
		XCTAssertThrowsError(try c.answer("fs:nothing", [""]))

		// The copy in Documents is kept: opening the example again reuses it.
		_ = try c.answer("app:openExample", [])
		XCTAssertEqual(try c.answer("fs:exists", ["b.bin"]) as? Bool, true)
	}

	func testANewGenericTroveStartsWithItsPluginsAndOpensAtItsWelcomeNote() throws {
		let folder = root.appendingPathComponent("Picked/Fresh")
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let c = channels()
		c.chooseFolder = { done in done(folder) }
		let plugins = #"["tasks","daily-planner"]"#
		let workspace = #"{"main":{"type":"split","children":[]}}"#
		var result: Result<Any, Error>?
		c.answerLater("app:chooseVault", [true, "generic", #"{}"#, [String](), "# Welcome\n", plugins, workspace]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: folder.appendingPathComponent(".ragstone/plugins.json"), encoding: .utf8), plugins)
		XCTAssertEqual(try String(contentsOf: folder.appendingPathComponent(".ragstone/workspace.json"), encoding: .utf8), workspace)

		// A folder with notes gets no welcome note, so it keeps opening as it did; its plugins file is never replaced.
		let used = root.appendingPathComponent("Picked/Used")
		try FileManager.default.createDirectory(at: used.appendingPathComponent(".ragstone"), withIntermediateDirectories: true)
		try "mine".write(to: used.appendingPathComponent("Lecture.md"), atomically: true, encoding: .utf8)
		try "[]".write(to: used.appendingPathComponent(".ragstone/plugins.json"), atomically: true, encoding: .utf8)
		c.chooseFolder = { done in done(used) }
		c.answerLater("app:chooseVault", [true, "generic", #"{}"#, [String](), "# Welcome\n", plugins, workspace]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: used.appendingPathComponent(".ragstone/plugins.json"), encoding: .utf8), "[]")
		XCTAssertFalse(FileManager.default.fileExists(atPath: used.appendingPathComponent(".ragstone/workspace.json").path))

		// Settings that are not JSON are refused.
		c.answerLater("app:chooseVault", [true, "generic", #"{}"#, [String](), NSNull(), "{not json", NSNull()]) { result = $0 }
		XCTAssertThrowsError(try result?.get())

		// Legal (AGLC4) / Legal (Bluebook): extra starter notes are written alongside Welcome.md and only safe filenames are kept.
		let legal = root.appendingPathComponent("Picked/LegalAglc4")
		try FileManager.default.createDirectory(at: legal, withIntermediateDirectories: true)
		c.chooseFolder = { done in done(legal) }
		let extra: [[String: Any]] = [
			["name": "Contract Law Assignment.md", "content": "# Assignment\n"],
			["name": "../escape.md", "content": "bad"],
			["name": ".hidden.md", "content": "bad"],
			["name": "script.js", "content": "bad"],
		]
		c.answerLater("app:chooseVault", [true, "legal-aglc4", NSNull(), [String](), "# Welcome\n", plugins, workspace, extra]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: legal.appendingPathComponent("Welcome.md"), encoding: .utf8), "# Welcome\n")
		XCTAssertEqual(try String(contentsOf: legal.appendingPathComponent("Contract Law Assignment.md"), encoding: .utf8), "# Assignment\n")
		XCTAssertEqual(try String(contentsOf: legal.appendingPathComponent(".ragstone/plugins.json"), encoding: .utf8), plugins)
		XCTAssertEqual(try String(contentsOf: legal.appendingPathComponent(".ragstone/workspace.json"), encoding: .utf8), workspace)
		XCTAssertFalse(FileManager.default.fileExists(atPath: legal.appendingPathComponent(".ragstone/planks.json").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: root.appendingPathComponent("Picked/escape.md").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: legal.appendingPathComponent(".hidden.md").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: legal.appendingPathComponent("script.js").path))
	}

	func testChoosingAFolderOpensItAndANewGenericOneGetsItsPlanks() throws {
		let folder = root.appendingPathComponent("Picked/Law")
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let c = channels()
		c.chooseFolder = { done in done(folder) }
		let planks = #"[{"id":"files"}]"#
		var result: Result<Any, Error>?
		c.answerLater("app:chooseVault", [true, "generic", planks]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: folder.appendingPathComponent(".ragstone/planks.json"), encoding: .utf8), planks)
		XCTAssertFalse(FileManager.default.fileExists(atPath: folder.appendingPathComponent(".ragstone/plugins.json").path))
		let recent = try c.answer("app:recent", []) as? [[String: Any]]
		XCTAssertEqual(recent?.first?["name"] as? String, "Law")
		XCTAssertEqual(recent?.first?["current"] as? Bool, true)

		// An existing planks file is left as it is; opening a fresh plain folder gets Generic planks (existing troves are untouched); a cancelled picker answers false; bad planks are refused.
		c.answerLater("app:chooseVault", [true, "generic", #"[{"id":"other"}]"#]) { result = $0 }
		XCTAssertEqual(try String(contentsOf: folder.appendingPathComponent(".ragstone/planks.json"), encoding: .utf8), planks)
		let plain = root.appendingPathComponent("Picked/Plain")
		try FileManager.default.createDirectory(at: plain, withIntermediateDirectories: true)
		c.chooseFolder = { done in done(plain) }
		c.answerLater("app:chooseVault", [false, "generic", planks]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: plain.appendingPathComponent(".ragstone/planks.json"), encoding: .utf8), planks)
		c.chooseFolder = { done in done(nil) }
		c.answerLater("app:chooseVault", [false, "generic", planks]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, false)
		c.answerLater("app:chooseVault", [true, "generic", "{not json"]) { result = $0 }
		XCTAssertThrowsError(try result?.get())
	}

	func testANewTroveFromATemplateGetsItsPlanksAndOnlySafeFolders() throws {
		let folder = root.appendingPathComponent("Picked/Semester")
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let c = channels()
		c.chooseFolder = { done in done(folder) }
		let planks = #"{"planks":[],"order":[],"hidden":["core:cite"]}"#
		var result: Result<Any, Error>?
		c.answerLater("app:chooseVault", [true, "template", planks, ["Torts/Cases", "Contracts", "../Outside", "/abs", ".ragstone/x", "a/./b"]]) { result = $0 }
		XCTAssertEqual(try result?.get() as? Bool, true)
		XCTAssertEqual(try String(contentsOf: folder.appendingPathComponent(".ragstone/planks.json"), encoding: .utf8), planks)
		var isDir: ObjCBool = false
		XCTAssertTrue(FileManager.default.fileExists(atPath: folder.appendingPathComponent("Torts/Cases").path, isDirectory: &isDir) && isDir.boolValue)
		XCTAssertTrue(FileManager.default.fileExists(atPath: folder.appendingPathComponent("Contracts").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: root.appendingPathComponent("Picked/Outside").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: folder.appendingPathComponent(".ragstone/x").path))
		XCTAssertFalse(FileManager.default.fileExists(atPath: folder.appendingPathComponent("a").path))
		XCTAssertEqual(Channels.safeFolders(["Torts", "Torts/", "a\\b", "C:x", " "]), ["Torts"])
	}

	func testThePageSaysWhenToCoverTheWindowInTheBackground() throws {
		let c = channels()
		XCTAssertFalse(c.coverInBackground)
		_ = try c.answer("app:coverInBackground", [true])
		XCTAssertTrue(c.coverInBackground)
		_ = try c.answer("app:coverInBackground", [false])
		XCTAssertFalse(c.coverInBackground)
		XCTAssertThrowsError(try c.answer("app:coverInBackground", ["yes"]))
	}

	func testSharingHandsOverACopyOfATroveFileAndRefusesTheRest() throws {
		let folder = root.appendingPathComponent("Picked/Share")
		try FileManager.default.createDirectory(at: folder.appendingPathComponent(".ragstone"), withIntermediateDirectories: true)
		try Data("# Essay".utf8).write(to: folder.appendingPathComponent("Essay.md"))
		try Data("{}".utf8).write(to: folder.appendingPathComponent(".ragstone/planks.json"))
		try FileManager.default.createDirectory(at: folder.appendingPathComponent("Torts"), withIntermediateDirectories: true)
		let c = channels()
		c.chooseFolder = { done in done(folder) }
		var result: Result<Any, Error>?
		c.answerLater("app:chooseVault", [false, "legal-aglc4", NSNull()]) { result = $0 }
		var shared: (url: URL, text: String)?
		c.shareFile = { url, closed in
			shared = (url, (try? String(contentsOf: url, encoding: .utf8)) ?? "")
			closed()
		}
		c.answerLater("app:shareFile", ["Essay.md"]) { result = $0 }
		XCTAssertNoThrow(try result?.get())
		XCTAssertEqual(shared?.url.lastPathComponent, "Essay.md")
		XCTAssertEqual(shared?.text, "# Essay")
		XCTAssertFalse(shared!.url.path.hasPrefix(folder.path), "the trove file itself was handed over")
		XCTAssertFalse(FileManager.default.fileExists(atPath: shared!.url.path), "the copy stays after the sheet closed")
		// A folder goes as a zip.
		try Data("# Duty".utf8).write(to: folder.appendingPathComponent("Torts/Duty.md"))
		var head = Data()
		let closed = expectation(description: "the folder was shared")
		c.shareFile = { url, done in
			shared = (url, "")
			head = (try? Data(contentsOf: url).prefix(2)) ?? Data()
			done()
		}
		c.answerLater("app:shareFile", ["Torts"]) { result = $0; closed.fulfill() }
		wait(for: [closed], timeout: 10)
		XCTAssertNoThrow(try result?.get())
		XCTAssertEqual(shared?.url.lastPathComponent, "Torts.zip")
		XCTAssertEqual(head, Data("PK".utf8))
		XCTAssertFalse(FileManager.default.fileExists(atPath: shared!.url.path), "the zip stays after the sheet closed")
		// Not Ragstone's own files, not the whole trove, nothing outside it.
		for path in [".ragstone/planks.json", "", "../../escape.md", "Missing.md"] {
			result = nil
			c.answerLater("app:shareFile", [path]) { result = $0 }
			XCTAssertThrowsError(try result?.get(), path)
		}
		// Printing checks what it is given before anything is shown.
		c.printPDF = { _, _, _, done in done(.success(Data("%PDF-".utf8))) }
		c.answerLater("app:printToPdf", [""]) { result = $0 }
		XCTAssertThrowsError(try result?.get())
		c.answerLater("app:printToPdf", ["<p>Hi</p>", ["pageSize": "A4"]]) { result = $0 }
		XCTAssertEqual(try result?.get() as? String, Data("%PDF-".utf8).base64EncodedString())
	}
}

/** The troves this device knows: bookmarks, the recent list, the example, where each is in words. */
final class TrovesTests: XCTestCase {
	private var root: URL!
	private var defaults: UserDefaults!
	private var suite: String!

	override func setUpWithError() throws {
		root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		for dir in ["example/.ragstone", "Law", "Medicine", "Documents"] {
			try FileManager.default.createDirectory(at: root.appendingPathComponent(dir), withIntermediateDirectories: true)
		}
		try "{}".write(to: root.appendingPathComponent("example/.ragstone/example.json"), atomically: true, encoding: .utf8)
		suite = "ragstone-troves-\(UUID().uuidString)"
		defaults = UserDefaults(suiteName: suite)
	}

	override func tearDownWithError() throws {
		defaults.removePersistentDomain(forName: suite)
		try? FileManager.default.removeItem(at: root)
	}

	private func make() -> Troves {
		Troves(defaults: defaults, documents: root.appendingPathComponent("Documents"), exampleSource: root.appendingPathComponent("example"), deviceStorage: "On My iPhone")
	}

	func testABookmarkRoundTrip() throws {
		let hb = make()
		let law = try hb.add(folder: root.appendingPathComponent("Law"))
		try hb.add(folder: root.appendingPathComponent("Medicine"))
		XCTAssertEqual(hb.current?.name, "Medicine")
		XCTAssertEqual(hb.recent().map { $0["name"] as? String }, ["Medicine", "Law"])

		// A new launch: the last one opens again, from its bookmark.
		let again = make()
		again.reopenLast()
		XCTAssertEqual(again.current?.name, "Medicine")
		XCTAssertTrue(again.open(location: law))
		XCTAssertEqual(again.current?.name, "Law")
		XCTAssertNotNil(try again.fs?.write("Torts.md", Data("x".utf8)))
		XCTAssertTrue(FileManager.default.fileExists(atPath: root.appendingPathComponent("Law/Torts.md").path))
		XCTAssertFalse(again.open(location: "Nowhere/Else"))
	}

	func testAFolderThatWentIsMissingAndCanBeForgotten() throws {
		let hb = make()
		let law = try hb.add(folder: root.appendingPathComponent("Law"))
		try hb.add(folder: root.appendingPathComponent("Medicine"))
		try FileManager.default.removeItem(at: root.appendingPathComponent("Law"))
		let gone = hb.recent().first { $0["path"] as? String == law }
		XCTAssertEqual(gone?["missing"] as? Bool, true)
		XCTAssertFalse(hb.open(location: law))
		hb.forget(location: law)
		XCTAssertEqual(hb.recent().count, 1)
		XCTAssertEqual(hb.current?.name, "Medicine", "the open one stays open")
	}

	func testTheExampleIsCopiedOnceAndAnUnrelatedFolderIsLeftAlone() throws {
		let hb = make()
		try FileManager.default.createDirectory(at: root.appendingPathComponent("Documents/Ragstone example"), withIntermediateDirectories: true)
		let location = try hb.openExample()
		XCTAssertEqual(location, "On My iPhone/Ragstone/Ragstone example 2", "a folder of that name that is not the example is not used")
		try hb.fs?.write("Mine.md", Data("mine".utf8))
		XCTAssertEqual(try make().openExample(), location)
		XCTAssertTrue(FileManager.default.fileExists(atPath: root.appendingPathComponent("Documents/Ragstone example 2/Mine.md").path))
	}

	func testAnOlderExampleIsLeftAloneAndTheNewOneCopiedBesideIt() throws {
		try #"{"version": 3}"#.write(to: root.appendingPathComponent("example/.ragstone/example.json"), atomically: true, encoding: .utf8)
		let old = root.appendingPathComponent("Documents/Ragstone example")
		try FileManager.default.createDirectory(at: old.appendingPathComponent(".ragstone"), withIntermediateDirectories: true)
		try "{}".write(to: old.appendingPathComponent(".ragstone/example.json"), atomically: true, encoding: .utf8)
		try "old".write(to: old.appendingPathComponent("Start here.md"), atomically: true, encoding: .utf8)
		let hb = make()
		let location = try hb.openExample()
		XCTAssertEqual(location, "On My iPhone/Ragstone/Ragstone example 2", "the older copy is not reused")
		XCTAssertEqual(try String(contentsOf: old.appendingPathComponent("Start here.md"), encoding: .utf8), "old")
		XCTAssertEqual(Troves.exampleVersion(root.appendingPathComponent("Documents/Ragstone example 2")), 3)
		XCTAssertEqual(try make().openExample(), location, "the new copy is opened again")
	}

	func testTheListKeepsTwelve() throws {
		let hb = make()
		for n in 1...14 {
			let dir = root.appendingPathComponent("Subject \(n)")
			try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
			try hb.add(folder: dir)
		}
		XCTAssertEqual(hb.recent().count, 12)
		XCTAssertEqual(hb.recent().first?["name"] as? String, "Subject 14")
	}

	func testWhereAFolderIsInWords() {
		let docs = URL(fileURLWithPath: "/var/mobile/Containers/Data/Application/ABC/Documents")
		let say = { (p: String) in Troves.location(of: URL(fileURLWithPath: p), documents: docs, deviceStorage: "On My iPad") }
		XCTAssertEqual(say("/private/var/mobile/Library/Mobile Documents/com~apple~CloudDocs/Law/Torts"), "iCloud Drive/Law/Torts")
		XCTAssertEqual(say("/var/mobile/Containers/Data/Application/ABC/Documents/Ragstone example"), "On My iPad/Ragstone/Ragstone example")
		XCTAssertEqual(say("/private/var/mobile/Containers/Shared/AppGroup/X/File Provider Storage/Notes"), "On My iPad/Notes")
		XCTAssertEqual(say("/Volumes/USB/Uni/Law/Notes"), "Uni/Law/Notes")
	}
}

/** A stand-in for WebKit's task: records what the handler sends. */
final class FakeTask: NSObject, WKURLSchemeTask {
	let request: URLRequest
	var response: HTTPURLResponse?
	var body = Data()
	var pieces = 0
	var finished = false
	var error: Error?

	init(_ request: URLRequest) { self.request = request }

	func didReceive(_ response: URLResponse) { self.response = response as? HTTPURLResponse }
	func didReceive(_ data: Data) { body.append(data); pieces += 1 }
	func didFinish() { finished = true }
	func didFailWithError(_ error: Error) { self.error = error }

	/** Wait (running the main queue, where answers arrive) until it finished or failed. */
	func wait(_ seconds: TimeInterval = 3) -> Bool {
		let until = Date().addingTimeInterval(seconds)
		while !finished && error == nil && Date() < until { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
		return finished
	}
}
