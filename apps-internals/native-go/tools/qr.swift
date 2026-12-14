import CoreImage
import Foundation

let filter = CIFilter(name: "CIQRCodeGenerator")!
filter.setValue(Data(CommandLine.arguments[1].utf8), forKey: "inputMessage")
filter.setValue("M", forKey: "inputCorrectionLevel")
let code = filter.outputImage!
let margin = code.extent.insetBy(dx: -4, dy: -4)
let paper = CIImage(color: .white).cropped(to: margin)
let image = code.composited(over: paper).transformed(by: CGAffineTransform(scaleX: 10, y: 10))
try CIContext(options: [.useSoftwareRenderer: true]).writePNGRepresentation(
    of: image, to: URL(fileURLWithPath: CommandLine.arguments[2]),
    format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB()
)
