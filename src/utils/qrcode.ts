import QRCode from "qrcode";

export async function generateQRCodeBuffer(text: string): Promise<Buffer> {
  return QRCode.toBuffer(text, {
    type: "png",
    width: 300,
    margin: 2,
    color: { dark: "#14b897", light: "#0d1117" },
    errorCorrectionLevel: "M",
  });
}