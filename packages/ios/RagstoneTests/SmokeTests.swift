import UIKit
import XCTest
@testable import Ragstone

/**
 * The page's smoke checks (packages/app/src/renderer/smoke.ts) in WebKit, on the iOS host: a throwaway trove
 * and settings (SmokeRun), in an iPad-sized window and in an iPhone-sized one (the compact layout, which leaves
 * out what needs a wide window: those checks say they are skipped). Every check must pass, the page must log no errors and no note
 * text, and the lockdown must refuse no navigation. Needs the built page (npm run build -w @ragstone/ios).
 */
final class SmokeTests: XCTestCase {
	func testTheSmokeChecksPassInWebKit() throws {
		try runSmoke(formFactor: "tablet", size: CGSize(width: 1194, height: 834))
	}

	/** An iPhone 15 Pro Max's window, in points. */
	func testTheSmokeChecksPassOnAPhoneSizedWindow() throws {
		try runSmoke(formFactor: "phone", size: CGSize(width: 430, height: 932))
	}

	/**
	 * Verifies the real native UIKit WKChildScrollView hierarchy inside WKWebView on an iPhone-sized window:
	 * - Outer WKWebView.scrollView stays locked (no rubber-banding or focus-panning of fixed chrome / Jetty).
	 * - CodeMirror .cm-scroller gets a vertically scrollable WKChildScrollView with zero horizontal overflow.
	 * - Embedded databases (![[Cases.base]] and ```base) get real horizontally scrollable WKChildScrollViews
	 *   in BOTH Live Preview and Reading View.
	 * - Opening a note keeps focus out of .cm-content (no unwanted keyboard popup) and keeps the Jetty button visible.
	 */
	func testNativeWebKitScrollViewsForEmbeddedDatabaseAndNote() throws {
		let run = try SmokeRun(formFactor: "phone")
		run.runChecks = false
		defer { run.cleanUp() }

		// Create notes with wide properties + a .base file + a host note embedding both ![[Cases.base]] and ```base.
		let dbDir = run.trove.appendingPathComponent("DB", isDirectory: true)
		try FileManager.default.createDirectory(at: dbDir, withIntermediateDirectories: true)
		for (name, court, year, citation, jurisdiction, summary) in [
			("Donoghue v Stevenson", "House of Lords", 1932, "[1932] AC 562", "United Kingdom", "Neighbour principle establishing modern negligence duty of care"),
			("Mabo v Queensland", "High Court of Australia", 1992, "(1992) 175 CLR 1", "Australia", "Recognition of native title at common law and rejection of terra nullius"),
			("Carlill v Carbolic Smoke Ball", "Court of Appeal", 1893, "[1893] 1 QB 256", "United Kingdom", "Unilateral contract formation and waiver of notice of acceptance"),
		] {
			let md = """
			---
			court: \(court)
			year: \(year)
			citation: "\(citation)"
			jurisdiction: \(jurisdiction)
			summary: "\(summary)"
			---
			# \(name)

			Case note body.
			"""
			try md.write(to: dbDir.appendingPathComponent("\(name).md"), atomically: true, encoding: .utf8)
		}
		let baseYaml = """
		filters: file.inFolder("DB")
		views:
		  - type: table
		    name: Cases
		    order: [file.name, note.court, note.year, note.citation, note.jurisdiction, note.summary]
		"""
		try baseYaml.write(to: dbDir.appendingPathComponent("Cases.base"), atomically: true, encoding: .utf8)
		let filler = (1...35).map { "Paragraph \($0) of the legal note providing ample vertical height for CodeMirror scrolling." }.joined(separator: "\n\n")
		let hostMd = """
		# Wide Database Embeds

		![[Cases.base]]

		```base
		\(baseYaml)
		```

		\(filler)
		"""
		try hostMd.write(to: dbDir.appendingPathComponent("Host.md"), atomically: true, encoding: .utf8)

		let page = PageViewController(smoke: run)
		let frame = CGRect(origin: .zero, size: CGSize(width: 430, height: 932))
		let window: UIWindow
		if let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
			window = UIWindow(windowScene: scene)
			window.frame = frame
		} else {
			window = UIWindow(frame: frame)
		}
		window.rootViewController = page
		window.makeKeyAndVisible()
		defer { window.isHidden = true }

		func spin(until timeout: TimeInterval = 10, _ cond: () -> Bool) -> Bool {
			let deadline = Date().addingTimeInterval(timeout)
			while Date() < deadline {
				if cond() { return true }
				RunLoop.current.run(until: Date().addingTimeInterval(0.05))
			}
			return cond()
		}

		func evalJS(_ script: String) -> Any? {
			guard let wv = page.debugWebView else { return nil }
			var result: Any?
			var done = false
			wv.evaluateJavaScript(script) { value, _ in
				result = value
				done = true
			}
			_ = spin(until: 5) { done }
			return result
		}

		func allScrollViews(in root: UIView) -> [UIScrollView] {
			var out: [UIScrollView] = []
			for sub in root.subviews {
				if let sv = sub as? UIScrollView { out.append(sv) }
				out.append(contentsOf: allScrollViews(in: sub))
			}
			return out
		}

		XCTAssertTrue(spin(until: 15) { page.debugWebView != nil }, "WKWebView created")
		XCTAssertTrue(spin(until: 20) { (evalJS("Boolean(globalThis.app && globalThis.app.workspace && globalThis.app.plugins?.getPlugin('database'))") as? Bool) == true }, "App and database plugin started")

		// Open DB/Host.md via workspace.openLinkText (same path as tapping a note).
		_ = evalJS("void globalThis.app.workspace.getLeaf(false).openFile(globalThis.app.vault.getFileByPath('DB/Host.md'))")
		XCTAssertTrue(spin(until: 10) {
			(evalJS("document.querySelectorAll('.cm-media-embed .database-table, .cm-code-block-widget .database-table').length") as? Int ?? 0) >= 2
		}, "Both embedded databases rendered in Live Preview")
		_ = spin(until: 0.4) { false }

		let webView = try XCTUnwrap(page.debugWebView)
		XCTAssertFalse(webView.scrollView.isScrollEnabled, "Outer WKWebView.scrollView should stay locked")
		XCTAssertFalse(webView.scrollView.bounces, "Outer WKWebView.scrollView should not bounce")
		XCTAssertEqual(webView.scrollView.contentOffset, .zero, "Outer WKWebView.scrollView should stay at origin")

		// Verify note open did not focus .cm-content or hide the Jetty button.
		let lpState = evalJS("""
		(() => {
			const btn = document.querySelector('.compact-jetty-button');
			const br = btn ? btn.getBoundingClientRect() : null;
			const scrollers = [...document.querySelectorAll('.database-view.is-embedded .database-scroll')].map((s) => ({
				w: Math.round(s.clientWidth), sw: Math.round(s.scrollWidth), h: Math.round(s.clientHeight), sh: Math.round(s.scrollHeight),
				ox: getComputedStyle(s).overflowX, oy: getComputedStyle(s).overflowY
			}));
			const cm = document.querySelector('.cm-scroller');
			return JSON.stringify({
				isTouch: document.body.classList.contains('is-touch'),
				hasKeyboard: document.body.classList.contains('has-keyboard'),
				cmFocused: !!document.activeElement?.closest('.cm-content'),
				jettyVisible: !!btn && !!br && br.height >= 44 && br.bottom <= window.innerHeight + 2,
				cm: cm ? { w: Math.round(cm.clientWidth), sw: Math.round(cm.scrollWidth), h: Math.round(cm.clientHeight), sh: Math.round(cm.scrollHeight) } : null,
				scrollers
			});
		})()
		""") as? String ?? "{}"
		print("LIVE PREVIEW DOM STATE: \(lpState)")

		let lpChildScrolls = allScrollViews(in: webView).filter { $0 !== webView.scrollView }
		let lpDesc = lpChildScrolls.map { "\(type(of: $0)) enabled=\($0.isScrollEnabled) bounds=\(Int($0.bounds.width))x\(Int($0.bounds.height)) content=\(Int($0.contentSize.width))x\(Int($0.contentSize.height))" }
		print("LIVE PREVIEW NATIVE SCROLL VIEWS (\(lpChildScrolls.count)):\n  " + lpDesc.joined(separator: "\n  "))

		XCTAssertTrue(lpState.contains("\"cmFocused\":false"), "Opening note on phone must not focus .cm-content: \(lpState)")
		XCTAssertTrue(lpState.contains("\"jettyVisible\":true"), "Jetty button must stay visible on note open: \(lpState)")
		let lpHoriz = lpChildScrolls.filter { $0.isScrollEnabled && $0.contentSize.width > $0.bounds.width + 50 && $0.bounds.height > 40 }
		let lpVert = lpChildScrolls.filter { $0.isScrollEnabled && $0.contentSize.height > $0.bounds.height + 50 && $0.contentSize.width <= $0.bounds.width + 2 }
		XCTAssertGreaterThanOrEqual(lpHoriz.count, 2, "Expected >=2 native horizontal WKChildScrollViews for embedded databases in Live Preview, found:\n\(lpDesc.joined(separator: "\n"))")
		XCTAssertGreaterThanOrEqual(lpVert.count, 1, "Expected >=1 native vertical-only WKChildScrollView for .cm-scroller in Live Preview, found:\n\(lpDesc.joined(separator: "\n"))")

		// Switch to Reading View and verify BOTH embedded databases STILL get native horizontal WKChildScrollViews!
		_ = evalJS("void globalThis.app.workspace.activeLeaf.view.setMode('preview')")
		XCTAssertTrue(spin(until: 10) {
			(evalJS("document.querySelectorAll('.markdown-reading-view .database-table').length") as? Int ?? 0) >= 2
		}, "Both embedded databases rendered in Reading View")
		_ = spin(until: 0.4) { false }

		let rvState = evalJS("""
		(() => {
			const scrollers = [...document.querySelectorAll('.markdown-reading-view .database-view.is-embedded .database-scroll')].map((s) => ({
				w: Math.round(s.clientWidth), sw: Math.round(s.scrollWidth), h: Math.round(s.clientHeight), sh: Math.round(s.scrollHeight),
				tableDisplay: getComputedStyle(s.querySelector('.database-table')).display
			}));
			return JSON.stringify({ scrollers });
		})()
		""") as? String ?? "{}"
		print("READING VIEW DOM STATE: \(rvState)")

		let rvChildScrolls = allScrollViews(in: webView).filter { $0 !== webView.scrollView }
		let rvDesc = rvChildScrolls.map { "\(type(of: $0)) enabled=\($0.isScrollEnabled) bounds=\(Int($0.bounds.width))x\(Int($0.bounds.height)) content=\(Int($0.contentSize.width))x\(Int($0.contentSize.height))" }
		print("READING VIEW NATIVE SCROLL VIEWS (\(rvChildScrolls.count)):\n  " + rvDesc.joined(separator: "\n  "))

		let rvHoriz = rvChildScrolls.filter { $0.isScrollEnabled && $0.bounds.width <= 430 && $0.contentSize.width > $0.bounds.width + 50 && $0.bounds.height > 40 }
		let rvVert = rvChildScrolls.filter { $0.isScrollEnabled && $0.contentSize.height > $0.bounds.height + 50 && $0.contentSize.width <= $0.bounds.width + 2 }
		XCTAssertGreaterThanOrEqual(rvHoriz.count, 2, "Expected >=2 native horizontal WKChildScrollViews fitting the phone width for embedded databases in Reading View, found:\n\(rvDesc.joined(separator: "\n"))")
		XCTAssertGreaterThanOrEqual(rvVert.count, 1, "Expected >=1 native vertical-only WKChildScrollView for .markdown-reading-view, found:\n\(rvDesc.joined(separator: "\n"))")
	}

	/**
	 * The iPhone's screenshots (runShots in smoke/shots.ts), written to the folder RAGSTONE_SHOTS names; skipped without
	 * it. `npm run shots:ios -w @ragstone/ios` runs this alone and compares them with test/visual/ios/.
	 */
	func testPhoneScreenshots() throws {
		guard let out = ProcessInfo.processInfo.environment["RAGSTONE_SHOTS"], !out.isEmpty else { throw XCTSkip("Screenshots run only with RAGSTONE_SHOTS (npm run shots:ios)") }
		let folder = URL(fileURLWithPath: out, isDirectory: true)
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		for old in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where old.pathExtension == "png" { try? FileManager.default.removeItem(at: old) }
		let report = try runPage(formFactor: "phone", size: CGSize(width: 430, height: 932), shots: folder)
		XCTAssertEqual(report["consoleErrors"] as? [String] ?? ["?"], [], "console errors")
		let taken = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { $0.hasSuffix(".png") }
		XCTAssertGreaterThanOrEqual(taken.count, 7, "screenshots taken: \(taken.sorted())")
	}

	/**
	 * The App Store's screenshots (npm run shots:store): the page's store tour at a store size, RAGSTONE_STORE_DEVICE
	 * phone-large (440 × 956 points) or phone-medium (402 × 874).
	 */
	func testStoreScreenshots() throws {
		let env = ProcessInfo.processInfo.environment
		guard env["RAGSTONE_STORE_SHOTS"] == "1", let out = env["RAGSTONE_SHOTS"], !out.isEmpty else { throw XCTSkip("Store screenshots run only with npm run shots:store") }
		let sizes: [String: (String, CGSize)] = [
			"phone-large": ("phone", CGSize(width: 440, height: 956)),
			"phone-medium": ("phone", CGSize(width: 402, height: 874)),
		]
		guard let (formFactor, size) = sizes[env["RAGSTONE_STORE_DEVICE"] ?? ""] else { throw XCTSkip("RAGSTONE_STORE_DEVICE is one of \(sizes.keys.sorted())") }
		let folder = URL(fileURLWithPath: out, isDirectory: true)
		try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		for old in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where old.pathExtension == "png" { try? FileManager.default.removeItem(at: old) }
		_ = try runPage(formFactor: formFactor, size: size, shots: folder)
		let taken = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { $0.hasSuffix(".png") }
		XCTAssertGreaterThanOrEqual(taken.count, 5, "screenshots taken: \(taken.sorted())")
	}

	private func runSmoke(formFactor: String, size: CGSize) throws {
		let report = try runPage(formFactor: formFactor, size: size)
		try check(report, formFactor: formFactor)
	}

	/** Loads the page in a window of `size` for a smoke run (or a screenshot run) and waits for its report. */
	private func runPage(formFactor: String, size: CGSize, shots: URL? = nil) throws -> [String: Any] {
		let run = try SmokeRun(formFactor: formFactor)
		run.shotsFolder = shots
		defer { run.cleanUp() }
		let page = PageViewController(smoke: run)
		let frame = CGRect(origin: .zero, size: size)
		let window: UIWindow
		if let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first {
			window = UIWindow(windowScene: scene)
			window.frame = frame
		} else {
			window = UIWindow(frame: frame)
		}
		window.rootViewController = page
		window.isHidden = false
		defer { window.isHidden = true }

		let reported = expectation(description: "the page's smoke report")
		run.onReport = { _ in reported.fulfill() }
		wait(for: [reported], timeout: 600)
		return try XCTUnwrap(run.report)
	}

	private func check(_ report: [String: Any], formFactor: String) throws {
		let checks = report["checks"] as? [[String: Any]] ?? []
		let failed = checks.filter { $0["ok"] as? Bool != true }
		let summary = failed.map { "\($0["name"] as? String ?? "?"): \(($0["detail"] as? String ?? "").prefix(300))" }.joined(separator: "\n")
		let skipped = checks.compactMap { c in (c["skipped"] as? String).map { "\(c["name"] as? String ?? "?") (\($0))" } }
		print("SMOKE (\(formFactor)): \(checks.count - failed.count) of \(checks.count) checks passed; \(skipped.count) skipped on this host:\n  " + skipped.joined(separator: "\n  "))
		if let error = report["error"] { XCTFail("The page could not run its checks: \(error)") }
		XCTAssertGreaterThan(checks.count, 50, "the checks ran")
		XCTAssertTrue(failed.isEmpty, "\(failed.count) checks failed:\n\(summary)")
		XCTAssertEqual(report["consoleErrors"] as? [String] ?? ["?"], [], "console errors")
		XCTAssertEqual(report["refusedNavigations"] as? Int, 0, "navigations refused")
		XCTAssertEqual(report["logLeaks"] as? Int, 0, "note text in a log")
	}
}
