import XCTest
@testable import Reedlight

/** Troves in the app's iCloud folder, with a temporary folder standing in for it (cloudOverride). */
final class TrovesCloudTests: XCTestCase {
	private var temp: URL!
	private var defaults: UserDefaults!
	private var troves: Troves!

	override func setUpWithError() throws {
		temp = FileManager.default.temporaryDirectory.appendingPathComponent("cloud-\(UUID().uuidString)", isDirectory: true)
		let cloud = temp.appendingPathComponent("Mobile Documents/\(Troves.cloudFolderName)/Documents", isDirectory: true)
		try FileManager.default.createDirectory(at: cloud, withIntermediateDirectories: true)
		let suite = "cloud-tests-\(UUID().uuidString)"
		defaults = UserDefaults(suiteName: suite)!
		troves = Troves(defaults: defaults, documents: temp.appendingPathComponent("Documents", isDirectory: true),
			exampleSource: temp.appendingPathComponent("example", isDirectory: true), deviceStorage: "On My iPhone")
		troves.cloudOverride = cloud
	}

	override func tearDownWithError() throws {
		try? FileManager.default.removeItem(at: temp)
	}

	func testANewTroveGoesInTheICloudFolderAndOpens() throws {
		let location = try troves.createInCloud(name: "  Law  ")
		XCTAssertEqual(location, "iCloud Drive/Reedlight/Law")
		XCTAssertTrue(TroveFS.isFolder(troves.cloudFolder()!.appendingPathComponent("Law").path))
		XCTAssertEqual(troves.current?.location, location)
		// The same name again: a new folder, not the old one.
		XCTAssertEqual(try troves.createInCloud(name: "Law"), "iCloud Drive/Reedlight/Law 2")
	}

	func testANameMustBeUsable() {
		XCTAssertNil(Troves.folderName("   "))
		XCTAssertNil(Troves.folderName(".hidden"))
		XCTAssertEqual(Troves.folderName("Torts/Contracts: 2026"), "Torts-Contracts- 2026")
		XCTAssertThrowsError(try troves.createInCloud(name: " "))
	}

	func testTrovesMadeOnAnotherDeviceAreListedAndOpen() throws {
		let cloud = troves.cloudFolder()!
		try FileManager.default.createDirectory(at: cloud.appendingPathComponent("From the iPad"), withIntermediateDirectories: true)
		try FileManager.default.createDirectory(at: cloud.appendingPathComponent(".hidden"), withIntermediateDirectories: true)
		let listed = troves.recent().compactMap { $0["path"] as? String }
		XCTAssertEqual(listed, ["iCloud Drive/Reedlight/From the iPad"])
		XCTAssertTrue(troves.open(location: "iCloud Drive/Reedlight/From the iPad"))
		// Listed once, however often the list is asked for.
		XCTAssertEqual(troves.recent().count, 1)
	}

	func testAListSavedBeforeTheICloudFolderStillLoads() throws {
		// As 0.26.5 saved it: no "cloud" key.
		let old = #"[{"location":"iCloud Drive/Law","name":"Law","time":1,"example":false}]"#
		defaults.set(Data(old.utf8), forKey: "troves")
		XCTAssertEqual(troves.entries().map(\.location), ["iCloud Drive/Law"])
	}

	func testWhereTheICloudFolderIsInWords() {
		let url = URL(fileURLWithPath: "/private/var/mobile/Library/Mobile Documents/\(Troves.cloudFolderName)/Documents/Law/Torts")
		XCTAssertEqual(Troves.location(of: url, documents: URL(fileURLWithPath: "/nowhere"), deviceStorage: "On My iPhone"), "iCloud Drive/Reedlight/Law/Torts")
	}
}
