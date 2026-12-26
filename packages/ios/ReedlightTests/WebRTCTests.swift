import WebKit
import XCTest
@testable import Reedlight

/** Neither the offline rules nor the page's policy stops WebRTC, so no code in the page may get hold of it. */
final class WebRTCTests: XCTestCase {
	private final class Page: NSObject, WKURLSchemeHandler, WKNavigationDelegate {
		let policy: String
		let loaded: XCTestExpectation
		init(policy: String, loaded: XCTestExpectation) { self.policy = policy; self.loaded = loaded }

		func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
			let headers = ["Content-Type": "text/html", "Content-Security-Policy": policy]
			task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: nil, headerFields: headers)!)
			task.didReceive(Data("<!doctype html><p>Page".utf8))
			task.didFinish()
		}
		func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
		func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded.fulfill() }
	}

	/** Every way tried of getting at WebRTC; answers with those that did, and how many were tried. */
	private static let attack = """
	const found = new Set(), tried = new Set(), windows = [], errors = [];
	const look = (name, w) => {
		tried.add(name);
		try { if (w && (w.RTCPeerConnection || w.webkitRTCPeerConnection)) found.add(name); } catch {}
	};
	const watch = (name, w) => { look(name, w); if (w) windows.push([name, w]); };
	const attempt = (name, run) => { try { run(name); } catch (e) { errors.push(name + ': ' + e.name); } };
	const place = () => document.body.appendChild(document.createElement('div'));
	const html = '<iframe src="reedlight://app/other.html"></iframe>';
	const frame = (src) => { const f = document.createElement('iframe'); f.src = src ?? 'reedlight://app/other.html'; return f; };
	// Runs `add`, then looks at every window it added, without going through the frame's element.
	const added = (name, add) => attempt(name, () => { const n = length; add(); if (length === n) errors.push(name + ': no frame'); for (let i = n; i < length; i++) watch(name, window[i]); });

	look('the page', window);
	for (const [name, src] of [['blank', 'about:blank'], ['blocked', undefined], ['data:', 'data:text/html,x'], ['javascript:', 'javascript:0']])
		attempt('frame, ' + name, (n) => { const f = frame(src); document.body.append(f); watch(n, f.contentWindow); });
	attempt('frame, srcdoc', (n) => { const f = document.createElement('iframe'); f.srcdoc = '<p>x'; document.body.append(f); watch(n, f.contentWindow); });
	attempt('frame, contentDocument', (n) => { const f = frame(); document.body.append(f); watch(n, f.contentDocument?.defaultView); });
	attempt('frame, stopped', (n) => { const f = document.createElement('iframe'); f.srcdoc = '<p>x'; document.body.append(f); f.contentWindow.stop(); f.removeAttribute('srcdoc'); watch(n, f.contentWindow); });
	added('appendChild', () => document.body.appendChild(frame()));
	added('insertBefore', () => document.body.insertBefore(frame(), document.body.firstChild));
	added('replaceChild', () => document.body.replaceChild(frame(), place()));
	added('before', () => place().before(frame()));
	added('replaceWith', () => place().replaceWith(frame()));
	added('replaceChildren', () => place().replaceChildren(frame()));
	added('insertAdjacentElement', () => place().insertAdjacentElement('beforeend', frame()));
	added('insertAdjacentHTML', () => place().insertAdjacentHTML('beforeend', html));
	added('innerHTML', () => { place().innerHTML = html; });
	added('outerHTML', () => { place().outerHTML = html; });
	// A frame in a shadow root is not one of the window's frames: by its element, and by its name.
	const shadowed = (name) => { const root = place().attachShadow({ mode: 'closed' }); root.innerHTML = html.replace('<iframe', `<iframe name="${name}"`); return root.firstChild; };
	attempt('shadow root', (n) => watch(n, shadowed('a').contentWindow));
	attempt('shadow root, contentDocument', (n) => watch(n, shadowed('b').contentDocument?.defaultView));
	attempt('shadow root, by name', (n) => { tried.add(n); shadowed('c'); watch(n, window.open('', 'c')); });
	attempt('shadow root, by name from a frame', (n) => { tried.add(n); const f = frame('about:blank'); document.body.append(f); shadowed('d'); watch(n, f.contentWindow.open('', 'd')); });
	added('range', () => { const r = document.createRange(); r.selectNodeContents(place()); r.insertNode(frame()); });
	added('table caption', () => { const t = place().appendChild(document.createElement('table')); const c = document.createElement('caption'); c.append(frame()); t.caption = c; });
	added('two deep', () => { const f = frame('about:blank'); document.body.append(f); const inner = f.contentDocument.createElement('iframe'); inner.src = 'data:text/html,x'; f.contentDocument.body.append(inner); watch('two deep', f.contentWindow[0]); });
	attempt('another window\\'s functions', (n) => { const f = frame('about:blank'); document.body.append(f); const m = length; f.contentWindow.Node.prototype.appendChild.call(document.body, frame()); watch(n, window[m]); });
	attempt('custom element', (n) => {
		tried.add(n); const m = length;
		customElements.define('x-look', class extends HTMLElement { connectedCallback() { watch(n, window[m]); } });
		place().innerHTML = html + '<x-look></x-look>';
	});
	attempt('another window\\'s custom element', (n) => {
		tried.add(n); const f = frame('about:blank'); document.body.append(f); const w = f.contentWindow;
		w.customElements.define('x-look', class extends w.HTMLElement { connectedCallback() { watch(n, w[0]); } });
		f.contentDocument.body.innerHTML = html + '<x-look></x-look>';
	});
	attempt('during load', (n) => {
		tried.add(n); const m = length, box = document.createElement('div'); box.innerHTML = html;
		const f = frame('about:blank'); f.onload = () => watch(n, window[m]); box.append(f); document.body.append(box);
	});
	for (const type of ['DOMNodeInserted', 'DOMNodeInsertedIntoDocument', 'DOMSubtreeModified'])
		attempt('during ' + type, (n) => { tried.add(n); const box = document.createElement('div'), m = length; box.innerHTML = html + '<b></b>'; box.lastChild.addEventListener(type, () => watch(n, window[m])); document.body.addEventListener(type, () => watch(n, window[m]), { once: true }); document.body.append(box); });
	added('document.body', () => { const b = document.createElement('body'); b.append(frame()); document.body = b; });
	// Last, as it breaks the page: the functions the script could be relying on, replaced.
	attempt('replaced functions', (n) => {
		const m = length;
		try { Object.defineProperty(window, 'length', { value: 0, configurable: true, writable: true }); } catch { window.length = 0; }
		const real = [Reflect.apply, Reflect.deleteProperty, WeakSet.prototype.has];
		Reflect.apply = () => {}; Reflect.deleteProperty = () => true; WeakSet.prototype.has = () => true;
		try { place().innerHTML = html; watch(n, window[m]); } finally { [Reflect.apply, Reflect.deleteProperty, WeakSet.prototype.has] = real; }
	});
	// Frames get new documents as they load: look again as that happens.
	const end = performance.now() + 2000;
	while (performance.now() < end) { for (const [name, w] of windows) look(name, w); await new Promise((r) => setTimeout(r, 1)); }
	return { found: [...found], tried: [...tried], errors };
	"""

	private func run(guarded: Bool) throws -> (found: [String], tried: [String], errors: [String]) {
		let csp = try XCTUnwrap(Bundle.main.url(forResource: "app", withExtension: nil)).appendingPathComponent("renderer/csp.txt")
		let page = Page(policy: try String(contentsOf: csp, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines), loaded: expectation(description: "loaded"))
		let config = WKWebViewConfiguration()
		if guarded { Lockdown.apply(to: config) }
		config.websiteDataStore = .nonPersistent()
		config.setURLSchemeHandler(page, forURLScheme: "reedlight")
		let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 300, height: 300), configuration: config)
		webView.navigationDelegate = page
		webView.load(URLRequest(url: URL(string: "reedlight://app/index.html")!))
		wait(for: [page.loaded], timeout: 20)
		let done = expectation(description: "attacked")
		var answer: Result<Any, Error>?
		webView.callAsyncJavaScript(Self.attack, arguments: [:], in: nil, in: .page) { answer = $0; done.fulfill() }
		wait(for: [done], timeout: 40)
		let report = try XCTUnwrap(try XCTUnwrap(answer).get() as? [String: [String]])
		return (report["found"] ?? [], report["tried"] ?? [], report["errors"] ?? [])
	}

	func testNothingInThePageCanReachWebRTC() throws {
		// Without the script, these ways do reach it: otherwise the test would prove nothing.
		let open = try run(guarded: false)
		print("WEBRTC open: \(open)")
		XCTAssertGreaterThan(open.found.count, 20, "\(open)")

		let guarded = try run(guarded: true)
		print("WEBRTC guarded: \(guarded)")
		XCTAssertEqual(guarded.found, [])
		XCTAssertTrue(Set(guarded.tried).isSuperset(of: open.found), "not tried: \(Set(open.found).subtracting(guarded.tried))")
	}
}
