use image::{ImageFormat, Rgb, RgbImage};

use super::*;

pub fn png(width: u32, height: u32) -> Vec<u8> {
    let image = RgbImage::from_fn(width, height, |x, _| {
        if x < width / 2 {
            Rgb([255, 0, 0])
        } else {
            Rgb([0, 0, 255])
        }
    });
    let mut png = Vec::new();
    image
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .unwrap();
    png
}

fn decode(jpeg: &[u8]) -> RgbImage {
    let reader = ImageReader::new(Cursor::new(jpeg))
        .with_guessed_format()
        .unwrap();
    assert_eq!(reader.format(), Some(ImageFormat::Jpeg));
    reader.decode().unwrap().to_rgb8()
}

#[test]
fn wide_images_are_scaled() {
    let banner = decode(&banner(&png(3000, 1000)).unwrap());
    assert_eq!(banner.dimensions(), (1500, 500));
    assert!(banner.get_pixel(10, 250)[0] > 200);
    assert!(banner.get_pixel(1490, 250)[2] > 200);
}

#[test]
fn other_shapes_are_cropped() {
    let tall = decode(&banner(&png(800, 1200)).unwrap());
    assert_eq!(tall.dimensions(), (1500, 500));
    let wide = decode(&banner(&png(3900, 600)).unwrap());
    assert_eq!(wide.dimensions(), (1500, 500));
    assert!(wide.get_pixel(10, 250)[0] > 200);
    assert!(wide.get_pixel(1490, 250)[2] > 200);
}

#[test]
fn flat_images_are_cropped_before_they_are_scaled() {
    let flat = decode(&banner(&png(4000, 1)).unwrap());
    assert_eq!(flat.dimensions(), (1500, 500));
    assert!(flat.get_pixel(10, 250)[0] > 200);
    assert!(flat.get_pixel(1490, 250)[2] > 200);
    let thin = decode(&banner(&png(600, 4000)).unwrap());
    assert_eq!(thin.dimensions(), (1500, 500));
}

#[test]
fn bad_images_are_refused() {
    assert_eq!(banner(b"not an image"), None);
    assert_eq!(banner(&png(300, 100)), None);
    assert_eq!(banner(&png(4001, 1000)), None);
    assert_eq!(banner(&png(1000, 4001)), None);
    let mut cut = png(1200, 400);
    cut.truncate(cut.len() / 2);
    assert_eq!(banner(&cut), None);
}

#[test]
fn place_pictures_are_shrunk_and_never_enlarged() {
    assert_eq!(
        decode(&place(&png(1920, 1080)).unwrap()).dimensions(),
        (1280, 720)
    );
    assert_eq!(
        decode(&place(&png(1080, 1920)).unwrap()).dimensions(),
        (720, 1280)
    );
    assert_eq!(
        decode(&place(&png(640, 360)).unwrap()).dimensions(),
        (640, 360)
    );
    assert_eq!(place(&png(300, 300)), None);
    assert_eq!(place(&png(400, 100)), None);
    assert_eq!(place(&png(4001, 1000)), None);
    assert_eq!(place(b"not an image"), None);
}
