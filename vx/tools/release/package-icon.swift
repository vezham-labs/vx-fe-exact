import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

// vx-bot/NOTE: Package the existing CRM web icon as an opaque RGB AppIcon.
// The mobile worker checks the dimensions and color format before any link.
let args = CommandLine.arguments
precondition(args.count == 3)
let source = URL(fileURLWithPath: args[1])
let output = URL(fileURLWithPath: args[2])
let size = 1024
let image = CGImageSourceCreateImageAtIndex(
    CGImageSourceCreateWithURL(source as CFURL, nil)!, 0, nil)!
precondition(image.width == size && image.height == size)
let canvas = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8,
                       bytesPerRow: size * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                       bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let rect = CGRect(x: 0, y: 0, width: size, height: size)
canvas.setFillColor(gray: 1, alpha: 1)
canvas.fill(rect)
canvas.draw(image, in: rect)
let png = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(png, canvas.makeImage()!, nil)
precondition(CGImageDestinationFinalize(png))
