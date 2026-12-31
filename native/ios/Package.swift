// swift-tools-version: 5.9
import PackageDescription
let package = Package(
    name: "RivunexIOS",
    platforms: [.iOS(.v16)],
    products: [.library(name: "RivunexIOS", targets: ["RivunexIOS"])],
    targets: [
        .target(name: "RivunexIOS", linkerSettings: [.linkedLibrary("sqlite3")]),
        .testTarget(name: "RivunexIOSTests", dependencies: ["RivunexIOS"], resources: [.copy("Fixtures")])
    ]
)
