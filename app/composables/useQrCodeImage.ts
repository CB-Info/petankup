import { encode } from "uqr";

const PIXELS_PER_MODULE = 24;
// Marge blanche demandée par la norme : sans elle, certains téléphones ne
// trouvent pas le QR code.
const QUIET_ZONE_MODULES = 4;

// Dessine un QR code en PNG, assez grand pour être imprimé. Une image, plutôt
// qu'un dessin dans la page : elle s'enregistre aussi d'un appui long.
export function useQrCodeImage(content: () => string) {
  return computed(() => drawQrCode(content()));
}

function drawQrCode(content: string): string {
  const qrCode = encode(content, { ecc: "M", border: QUIET_ZONE_MODULES });
  const canvas = document.createElement("canvas");
  canvas.width = qrCode.size * PIXELS_PER_MODULE;
  canvas.height = canvas.width;

  const context = canvas.getContext("2d");
  if (context === null) return "";
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "black";
  qrCode.data.forEach((row, rowIndex) => {
    row.forEach((moduleIsDark, columnIndex) => {
      if (!moduleIsDark) return;
      context.fillRect(
        columnIndex * PIXELS_PER_MODULE,
        rowIndex * PIXELS_PER_MODULE,
        PIXELS_PER_MODULE,
        PIXELS_PER_MODULE,
      );
    });
  });
  return canvas.toDataURL("image/png");
}
