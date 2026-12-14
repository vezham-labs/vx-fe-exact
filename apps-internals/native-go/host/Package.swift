// swift-tools-version: 5.9
import Foundation
import PackageDescription

let exact = ProcessInfo.processInfo.environment["EXACT"] ?? "../.exact/checkout"
let products = ["ExactCore", "ExactKit", "ExactGroupedLists", "ExactCollections", "ExactControls", "ExactNavigation"]

let package = Package(
    name: "NativeGo",
    platforms: [.macOS(.v14), .iOS(.v17)],
    dependencies: [.package(name: "Exact", path: exact + "/host/apple")],
    targets: [
        .executableTarget(
            name: "NativeGo",
            dependencies: products.map { .product(name: $0, package: "Exact") },
            linkerSettings: [.linkedLibrary("iconv"), .linkedFramework("Security")]
        )
    ]
)
