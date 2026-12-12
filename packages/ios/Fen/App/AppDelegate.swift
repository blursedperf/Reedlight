import UIKit

@main
/** The app's one scene, "Default", is named in Info.plist (UISceneConfigurations) with SceneDelegate as its delegate. */
final class AppDelegate: UIResponder, UIApplicationDelegate {}

/** One scene with one window, holding the page. */
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
	var window: UIWindow?
	private var page: PageViewController?

	func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
		guard let scene = scene as? UIWindowScene else { return }
		let page = PageViewController()
		let window = UIWindow(windowScene: scene)
		window.rootViewController = page
		window.makeKeyAndVisible()
		self.window = window
		self.page = page
	}

	func sceneWillResignActive(_ scene: UIScene) {
		page?.resignedActive()
	}

	func sceneDidDisconnect(_ scene: UIScene) {
		page?.willTerminate()
	}

	func sceneWillEnterForeground(_ scene: UIScene) {
		page?.enteredForeground()
	}

	func sceneDidEnterBackground(_ scene: UIScene) {
		page?.enteredBackground()
	}
}

/** The system clipboard for the bridge. */
final class Pasteboard: TextClipboard {
	var text: String? {
		get { UIPasteboard.general.string }
		set { UIPasteboard.general.string = newValue }
	}
}
