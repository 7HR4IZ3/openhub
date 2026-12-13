/**
 * Puts the PNG at `url` on the clipboard, or downloads it as `filename`
 * where the browser can't copy images. ClipboardItem gets a promise, so
 * Safari keeps the click's permission while the image is drawn.
 */
export async function copyImage(url: string, filename: string): Promise<"copied" | "downloaded"> {
  const fetchPng = async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Couldn't draw that code.");
    return res.blob();
  };
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = fetchPng();
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "copied";
    } catch {
      // Fall through to a download, reusing the image if it arrived.
      try {
        return download(await blob, filename);
      } catch {
        throw new Error("Couldn't draw that code.");
      }
    }
  }
  return download(await fetchPng(), filename);
}

function download(blob: Blob, filename: string): "downloaded" {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return "downloaded";
}
