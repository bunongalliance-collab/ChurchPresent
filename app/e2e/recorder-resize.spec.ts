import { expect, test } from "@playwright/test";

// Resizing the window across the phone breakpoint must keep the camera picture (the layouts have separate video elements).
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test("the camera picture stays on when the window crosses the phone breakpoint", async ({ page }) => {
  await page.goto("/#live");
  const feed = () => page.evaluate(() => {
    const v = document.querySelector("video.rc-video") as HTMLVideoElement | null;
    return { has: !!v?.srcObject, ready: v ? v.readyState >= 2 && v.videoWidth > 0 : false };
  });
  await expect.poll(feed, { timeout: 20000 }).toEqual({ has: true, ready: true });
  const start = page.viewportSize()!;
  const other = start.width > 860 ? { width: 420, height: 860 } : { width: 1280, height: 800 };
  await page.setViewportSize(other);
  await expect.poll(feed, { timeout: 20000 }).toEqual({ has: true, ready: true });
  await page.setViewportSize(start);
  await expect.poll(feed, { timeout: 20000 }).toEqual({ has: true, ready: true });
});
