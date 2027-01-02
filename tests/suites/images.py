import io

import requests
from PIL import Image

from ..utils.context import Context
from ..utils.events import EventStream
from ..utils.fake_twitch import user_id_of
from ..utils.test_case import TestCase

NO_EDIT_SETTINGS = "The streamer has not let you edit the settings."


def image(width: int, height: int, format_: str = "PNG", color: tuple = (200, 40, 40)) -> bytes:
    picture = Image.new("RGB", (width, height), color)
    for x in range(width // 2 - 5, width // 2 + 5):
        for y in range(height):
            picture.putpixel((x, y), (255, 255, 255))
    output = io.BytesIO()
    picture.save(output, format_)
    return output.getvalue()


class ImagesTestCase(TestCase):
    """Banner images of premium streamers' pages."""

    def setup(self):
        self.premium = self.sign_in_premium("imagespremium")
        self.page_id = self.premium.page_id()
        self.viewer = self.frontend.viewer(self.page_id)

    def teardown(self):
        if hasattr(self, "premium"):
            self.premium.remove_image()

    def served(self, version: str) -> requests.Response:
        return requests.get(f"{self.backend.url}/pages/{self.page_id}/image?v={version}", timeout=10)


class ImagesStoredTestCase(ImagesTestCase):
    """The backend with a storage for the banners, and without one again afterwards."""

    def setup(self):
        self.storage = self.backend.files_dir / "storage"
        super().setup()

    def teardown(self):
        super().teardown()
        self.backend.restart()

    def start_with_storage(self):
        self.backend.restart(extra=["--storage", str(self.storage)])


class ImagesUpload(ImagesTestCase):
    """Crop an uploaded banner to 3:1 around the center, re-encode it as a 1500×500 JPEG and serve it for a year."""

    def run(self):
        with EventStream(self.frontend, f"/pages/{self.page_id}/events") as events:
            settings = self.premium.upload_image(image(1200, 1200))
            version = settings["image"]
            self.assert_true(isinstance(version, str) and version != "", settings)
            self.assert_equal(self.viewer.profile()["image"], version)
            self.assert_equal(self.premium.account()["settings"]["image"], version)
            events.wait_for("page", 5)
        response = self.served(version)
        self.assert_equal(response.status_code, 200)
        self.assert_equal(response.headers["content-type"], "image/jpeg")
        cache = response.headers.get("cache-control", "")
        self.assert_true("immutable" in cache and "max-age=31536000" in cache, cache)
        banner = Image.open(io.BytesIO(response.content))
        self.assert_equal([banner.format, banner.size], ["JPEG", (1500, 500)])
        self.assert_equal(banner.getexif(), {}, "nothing but pixels is kept")
        center = banner.getpixel((750, 250))
        assert isinstance(center, tuple)
        self.assert_true(all(channel > 200 for channel in center), f"the center stays white {center}")
        self.assert_equal(
            self.premium.upload_image(image(1200, 1200))["image"], version, "same image, same version"
        )
        for width, height, format_ in [
            (600, 200, "PNG"),
            (4000, 4000, "PNG"),
            (600, 4000, "JPEG"),
            (4000, 600, "WEBP"),
            (900, 300, "GIF"),
        ]:
            version = self.premium.upload_image(image(width, height, format_, (10, 90, 200)))["image"]
            banner = Image.open(io.BytesIO(self.served(version).content))
            self.assert_equal(banner.size, (1500, 500), f"{width}×{height} {format_}")
        self.assert_equal(self.premium.remove_image()["image"], None)
        self.assert_equal(self.viewer.profile()["image"], None)
        self.assert_equal(self.served(version).status_code, 404)


class ImagesRefused(ImagesTestCase):
    """Refuse banners too small, too large, not images or from streamers who are not premium."""

    def run(self):
        for data in [
            image(599, 600),
            image(4001, 1000),
            image(1000, 4001),
            b"",
            b"not an image",
            image(1200, 600)[:200],
            b"<svg xmlns='http://www.w3.org/2000/svg' width='3000' height='1000'/>",
        ]:
            self.assert_refused(lambda data=data: self.premium.upload_image(data))
        self.assert_refused(lambda: self.premium.upload_image(image(1500, 500) + b"\0" * (2 * 1024 * 1024)))
        self.assert_equal(self.viewer.profile()["image"], None)
        normal = self.sign_in("normalimage")
        self.assert_backend_error(403, lambda: normal.upload_image(image(1500, 500)))
        self.assert_equal(normal.remove_image()["image"], None)
        self.assert_equal(
            requests.get(f"{self.backend.url}/pages/{normal.page_id()}/image", timeout=10).status_code, 404
        )


class ImagesByAssistants(ImagesTestCase):
    """Let an assistant the streamer lets edit the settings change the banner of a premium streamer, but not of others."""

    def run(self):
        assistant = self.sign_in("imagemod")
        self.premium.add_assistant("twitch", "imagemod")
        try:
            self.assert_backend_error(
                403, lambda: assistant.upload_image(image(1500, 500), self.page_id), NO_EDIT_SETTINGS
            )
            self.assert_backend_error(
                403, lambda: assistant.remove_image(page_id=self.page_id), NO_EDIT_SETTINGS
            )
            self.premium.set_assistant_edit_settings("twitch", user_id_of("imagemod"), True)
            settings = assistant.upload_image(image(1500, 500), self.page_id)
            self.assert_equal(self.viewer.profile()["image"], settings["image"])
            self.assert_equal(assistant.remove_image(page_id=self.page_id)["image"], None)
        finally:
            self.premium.remove_assistant("twitch", user_id_of("imagemod"))
        self.assert_backend_error(403, lambda: assistant.upload_image(image(1500, 500), self.page_id))
        normal = self.sign_in("imagenormal")
        normal.add_assistant("twitch", "imagemod")
        normal.set_assistant_edit_settings("twitch", user_id_of("imagemod"), True)
        self.assert_backend_error(403, lambda: assistant.upload_image(image(1500, 500), normal.page_id()))
        normal.remove_assistant("twitch", user_id_of("imagemod"))


class ImagesUploadStored(ImagesStoredTestCase, ImagesUpload):
    """Crop, re-encode and serve banners the same way from a storage."""

    def setup(self):
        super().setup()
        self.start_with_storage()


class ImagesRefusedStored(ImagesStoredTestCase, ImagesRefused):
    """Refuse the same banners with a storage."""

    def setup(self):
        super().setup()
        self.start_with_storage()


class ImagesByAssistantsStored(ImagesStoredTestCase, ImagesByAssistants):
    """Let the same assistants change a banner in a storage."""

    def setup(self):
        super().setup()
        self.start_with_storage()


class ImagesMoveToStorage(ImagesStoredTestCase):
    """Serve a banner from before the storage the same after moving there, and one uploaded to it after a restart."""

    def run(self):
        version = self.premium.upload_image(image(1200, 400))["image"]
        banner = self.served(version).content
        self.start_with_storage()
        self.assert_equal(self.viewer.profile()["image"], version)
        self.assert_equal(self.served(version).content, banner)
        version = self.premium.upload_image(image(1200, 400, color=(10, 90, 200)))["image"]
        replaced = self.served(version).content
        self.assert_true(replaced != banner)
        self.start_with_storage()
        self.assert_equal(self.served(version).content, replaced)


class ImagesS3TestCase(ImagesStoredTestCase):
    """The backend with an S3 bucket as the storage, and without one again afterwards."""

    def teardown(self):
        self.backend.fake_s3.down = False
        super().teardown()
        self.backend.fake_s3.reset()

    def start_with_storage(self):
        self.backend.restart(extra=self.backend.fake_s3.options("some/prefix"))

    def key(self, version: str) -> str:
        return f"some/prefix/banners/{self.page_id}-{version}.jpg"


class ImagesUploadS3(ImagesS3TestCase, ImagesUploadStored):
    """Crop, re-encode and serve banners the same way from S3."""


class ImagesRefusedS3(ImagesS3TestCase, ImagesRefusedStored):
    """Refuse the same banners with S3."""


class ImagesByAssistantsS3(ImagesS3TestCase, ImagesByAssistantsStored):
    """Let the same assistants change a banner in S3."""


class ImagesMoveToS3(ImagesS3TestCase, ImagesMoveToStorage):
    """Serve a banner from before S3 the same after moving there, and keep only the one used, under the prefix."""

    def run(self):
        self.backend.fake_s3.objects["banners/other.jpg"] = b"another copy's"
        self.backend.fake_s3.objects["some/prefix/banners/unused.jpg"] = b"unused"
        super().run()
        version = self.viewer.profile()["image"]
        self.assert_equal(self.backend.fake_s3.keys(), ["banners/other.jpg", self.key(version)])
        self.premium.remove_image()
        self.assert_equal(self.backend.fake_s3.keys(), ["banners/other.jpg"])


class ImagesS3Down(ImagesS3TestCase):
    """Start while S3 is down, refuse uploads until it is back and then take them."""

    def run(self):
        fake_s3 = self.backend.fake_s3
        fake_s3.down = True
        self.start_with_storage()
        self.assert_backend_error(500, lambda: self.premium.upload_image(image(1500, 500)))
        self.assert_equal(self.viewer.profile()["image"], None)
        fake_s3.down = False
        version = self.premium.upload_image(image(1500, 500))["image"]
        self.assert_equal(self.served(version).status_code, 200)
        fake_s3.down = True
        self.assert_equal(self.served(version).status_code, 404)
        fake_s3.down = False
        self.assert_equal(self.served(version).status_code, 200)


class ImagesS3Options(ImagesS3TestCase):
    """Refuse to start with an unknown kind of storage, without S3's options or with an access key S3 refuses."""

    def run(self):
        for extra, reason in [
            (["--storage", "gs://bucket"], "gs:// is not supported"),
            (["--storage", "s3://bucket"], "--s3-region, --s3-access-key-id, --s3-secret-access-key"),
            (self.backend.fake_s3.options("", "wrong"), "InvalidAccessKeyId"),
        ]:
            refused = self.backend.run(extra=extra)
            self.assert_not_equal(refused.returncode, 0)
            self.assert_in(reason, refused.stderr)


class ImagesDeletedWithAccount(ImagesStoredTestCase):
    """Stop serving the stored banner of a deleted account."""

    def run(self):
        self.start_with_storage()
        version = self.premium.upload_image(image(1200, 400))["image"]
        self.assert_equal(self.served(version).status_code, 200)
        self.premium.delete_account()
        del self.premium
        self.assert_equal(self.served(version).status_code, 404)


def tests(context: Context):
    return [
        ImagesUpload(context),
        ImagesRefused(context),
        ImagesByAssistants(context),
        ImagesUploadStored(context),
        ImagesRefusedStored(context),
        ImagesByAssistantsStored(context),
        ImagesMoveToStorage(context),
        ImagesDeletedWithAccount(context),
        ImagesUploadS3(context),
        ImagesRefusedS3(context),
        ImagesByAssistantsS3(context),
        ImagesMoveToS3(context),
        ImagesS3Down(context),
        ImagesS3Options(context),
    ]
