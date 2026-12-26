import WebKit

/**
 * WebRTC goes round the offline rule list and the page's policy, and WebKit has no public setting for it: this script
 * takes it away. A frame just added to a page has a window of its own before any script is run in it, so whatever can add
 * one is followed by a sweep of the page's frames. Lockdown Mode would also do it, but WAV and FLAC then do not play.
 */
enum WebRTC {
	static func remove(from config: WKWebViewConfiguration) {
		config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: false, in: .page))
	}

	/** Uses only functions it took at the start, so that code run later cannot change what it does. */
	static let script = """
	(() => {
		'use strict';
		const { apply, defineProperty, deleteProperty, getOwnPropertyDescriptor } = Reflect;
		const { has, add } = WeakSet.prototype;
		const seen = new WeakSet();
		const gone = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCIceCandidate', 'RTCIceTransport', 'RTCDtlsTransport', 'RTCSctpTransport', 'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCSessionDescription', 'RTCCertificate'];
		const each = (list, run) => { for (let i = 0; i < list.length; i++) run(list[i]); };
		const guard = (w) => {
			// A page of another origin cannot be reached from here, and has had this script itself.
			try { each(gone, (name) => deleteProperty(w, name)); } catch { return; }
			if (apply(has, seen, [w.document])) return;
			apply(add, seen, [w.document]);
			// `length` can be replaced by the page: its own getter cannot.
			const count = getOwnPropertyDescriptor(w, 'length')?.get;
			const sweep = () => { const n = count ? apply(count, w, []) : 64; for (let i = 0; i < n; i++) if (w[i]) guard(w[i]); };
			// What gives out a frame's window or document cleans that one: a frame in a shadow root is not in the list.
			const handOver = (found) => {
				sweep();
				let to = null;
				try { to = found?.defaultView ?? found; } catch { to = found; }
				if (to) guard(to);
				return found;
			};
			const wrap = (type, names, part) => {
				const proto = w[type]?.prototype;
				if (proto) each(names, (name) => {
					const d = getOwnPropertyDescriptor(proto, name);
					const f = d?.[part];
					if (typeof f !== 'function') return;
					d[part] = part === 'get' ? function () { return handOver(apply(f, this, [])); }
						: part === 'set' ? function (v) { try { apply(f, this, [v]); } finally { sweep(); } }
						: function (...args) { try { return apply(f, this, args); } finally { sweep(); } };
					defineProperty(proto, name, d);
				});
			};
			wrap('Node', ['appendChild', 'insertBefore', 'replaceChild'], 'value');
			each(['Element', 'Document', 'DocumentFragment'], (type) => wrap(type, ['append', 'prepend', 'replaceChildren', 'moveBefore'], 'value'));
			each(['Element', 'CharacterData', 'DocumentType'], (type) => wrap(type, ['before', 'after', 'replaceWith'], 'value'));
			wrap('Element', ['insertAdjacentElement', 'insertAdjacentHTML', 'setHTML', 'setHTMLUnsafe'], 'value');
			wrap('ShadowRoot', ['setHTML', 'setHTMLUnsafe'], 'value');
			wrap('Document', ['write', 'writeln', 'execCommand', 'open', 'close'], 'value');
			wrap('Range', ['insertNode', 'surroundContents'], 'value');
			wrap('HTMLSelectElement', ['add'], 'value');
			wrap('HTMLOptionsCollection', ['add'], 'value');
			wrap('Element', ['innerHTML', 'outerHTML'], 'set');
			wrap('ShadowRoot', ['innerHTML'], 'set');
			wrap('Document', ['body'], 'set');
			wrap('HTMLTableElement', ['caption', 'tHead', 'tFoot'], 'set');
			each(['HTMLIFrameElement', 'HTMLFrameElement', 'HTMLObjectElement', 'HTMLEmbedElement'], (type) => wrap(type, ['contentWindow', 'contentDocument'], 'get'));
			const { open } = w;
			defineProperty(w, 'open', { value: function (...args) { return handOver(apply(open, w, args)); }, writable: true, configurable: true, enumerable: true });
			// Code that runs in the middle of an addition: custom elements (not used in Reedlight) and events.
			const registry = w.CustomElementRegistry?.prototype;
			if (registry) defineProperty(registry, 'define', { value() { throw new TypeError('Custom elements are off in Reedlight'); }, writable: false, configurable: false });
			each(['load', 'error', 'DOMNodeInserted', 'DOMNodeInsertedIntoDocument', 'DOMSubtreeModified'], (type) => {
				w.addEventListener(type, sweep, true);
				w.document.addEventListener(type, sweep, true);
			});
			// Anything missed above is swept before other code waiting on a promise or a timer.
			new w.MutationObserver(sweep).observe(w.document, { childList: true, subtree: true });
			sweep();
		};
		guard(globalThis);
	})();
	"""
}
