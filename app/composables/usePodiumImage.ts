import nightPodiumUrl from "~/assets/illustrations/podium-nuit.webp";
import { fitTextOnOneLine } from "../utils/podium-image";
import type { PodiumContent, PodiumTeam } from "../utils/podium-content";

// Dessine l'image du podium sur le téléphone : rien ne part vers un serveur.
// Toutes les mesures sont en pixels de l'image.
const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;
const SIDE_MARGIN = 72;
const CENTER_X = IMAGE_WIDTH / 2;
const CONTENT_WIDTH = IMAGE_WIDTH - 2 * SIDE_MARGIN;

// Le haut de l'illustration est vide : elle commence au-dessus du cadre.
const PODIUM_PICTURE = { top: -70, fadeTop: 640 };
const RUNNERS_UP_CARD = { top: 950, rowHeight: 124, padding: 14, radius: 64 };
const MOST_RUNNERS_UP = 2;

const IMAGE_FONT = "Bricolage Grotesque";
const TITLE_WEIGHT = 700;

type Palette = Record<"night" | "nightCard" | "text" | "subtleText", string>;

type TextLine = {
  text: string;
  x: number;
  baselineY: number;
  maxWidth: number;
  align: CanvasTextAlign;
  color: string;
  weight: number;
  largestFontSize: number;
  smallestFontSize: number;
};

export function usePodiumImage() {
  return { drawPodiumImage };
}

async function drawPodiumImage(content: PodiumContent): Promise<Blob> {
  const [podiumPicture] = await Promise.all([
    loadPicture(nightPodiumUrl),
    loadImageFonts(content),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("L'image n'a pas pu être dessinée.");

  const palette = readPalette();
  context.fillStyle = palette.night;
  context.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);

  // Avec moins de trois équipes, le dessin descend pour rester centré.
  const missingRowCount = MOST_RUNNERS_UP - content.runnersUp.length;
  context.save();
  context.translate(0, (missingRowCount * RUNNERS_UP_CARD.rowHeight) / 2);
  drawPodiumPicture(context, palette, podiumPicture);
  drawChampions(context, palette, content.champions);
  drawRunnersUp(context, palette, content.runnersUp);
  context.restore();

  drawTournamentName(context, palette, content.tournamentName);
  drawFooter(context, palette, content.footer);
  return exportAsPng(canvas);
}

async function loadPicture(url: string): Promise<HTMLImageElement> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  return picture;
}

// Un canvas n'attend pas les polices : non chargées, il écrirait avec une autre.
// Le texte est donné, car une police est découpée par jeux de caractères. Si le
// réseau manque, l'image reste lisible avec la police du téléphone.
async function loadImageFonts(content: PodiumContent): Promise<void> {
  const writtenText = `Pétankup 123 … ${JSON.stringify(content)}`;
  await Promise.allSettled(
    [500, 600, TITLE_WEIGHT].map((weight) =>
      document.fonts.load(`${weight} 40px "${IMAGE_FONT}"`, writtenText),
    ),
  );
}

// Les couleurs viennent de la charte (main.css), jamais d'une copie.
function readPalette(): Palette {
  const rootStyle = getComputedStyle(document.documentElement);
  const readVariable = (name: string) => rootStyle.getPropertyValue(name).trim();
  return {
    night: readVariable("--pk-night"),
    nightCard: readVariable("--pk-night-card"),
    text: readVariable("--pk-on-night"),
    subtleText: readVariable("--pk-on-night-subtle"),
  };
}

// Le bas de l'illustration se fond dans le noir, là où commence le texte.
function drawPodiumPicture(
  context: CanvasRenderingContext2D,
  palette: Palette,
  picture: HTMLImageElement,
) {
  const { top, fadeTop } = PODIUM_PICTURE;
  const height = (IMAGE_WIDTH * picture.naturalHeight) / picture.naturalWidth;
  const bottom = top + height;
  context.drawImage(picture, 0, top, IMAGE_WIDTH, height);

  const fade = context.createLinearGradient(0, fadeTop, 0, bottom);
  fade.addColorStop(0, `${palette.night}00`);
  fade.addColorStop(0.5, palette.night);
  context.fillStyle = fade;
  // Un pixel de plus : le bord de l'illustration tombe entre deux pixels.
  context.fillRect(0, fadeTop, IMAGE_WIDTH, bottom - fadeTop + 1);
}

function drawTournamentName(
  context: CanvasRenderingContext2D,
  palette: Palette,
  tournamentName: string,
) {
  drawTextLine(context, {
    text: tournamentName,
    x: CENTER_X,
    baselineY: 112,
    maxWidth: CONTENT_WIDTH,
    align: "center",
    color: palette.text,
    weight: 600,
    largestFontSize: 44,
    smallestFontSize: 30,
  });
}

function drawChampions(
  context: CanvasRenderingContext2D,
  palette: Palette,
  champions: PodiumTeam,
) {
  const centeredLine = {
    x: CENTER_X,
    maxWidth: CONTENT_WIDTH,
    align: "center" as const,
  };
  drawTextLine(context, {
    ...centeredLine,
    text: champions.teamName,
    baselineY: 838,
    color: palette.text,
    weight: TITLE_WEIGHT,
    largestFontSize: 128,
    smallestFontSize: 44,
  });
  drawTextLine(context, {
    ...centeredLine,
    text: champions.victorySentence,
    baselineY: 902,
    color: palette.subtleText,
    weight: 500,
    largestFontSize: 42,
    smallestFontSize: 26,
  });
}

function drawRunnersUp(
  context: CanvasRenderingContext2D,
  palette: Palette,
  runnersUp: PodiumTeam[],
) {
  if (runnersUp.length === 0) return;
  const { top, rowHeight, padding, radius } = RUNNERS_UP_CARD;
  context.fillStyle = palette.nightCard;
  context.beginPath();
  context.roundRect(
    SIDE_MARGIN, top,
    CONTENT_WIDTH, runnersUp.length * rowHeight + 2 * padding,
    radius,
  );
  context.fill();
  runnersUp.forEach((team, rowIndex) =>
    drawRunnerUp(context, palette, team, top + padding + rowIndex * rowHeight),
  );
}

function drawRunnerUp(
  context: CanvasRenderingContext2D,
  palette: Palette,
  team: PodiumTeam,
  rowTop: number,
) {
  const rankLeft = SIDE_MARGIN + 48;
  const namesLeft = rankLeft + 84;
  const winCountRight = IMAGE_WIDTH - SIDE_MARGIN - 48;
  const winCountWidth = 210;

  drawTextLine(context, {
    text: String(team.rank),
    x: rankLeft,
    baselineY: rowTop + 80,
    maxWidth: 60,
    align: "left",
    color: palette.text,
    weight: TITLE_WEIGHT,
    largestFontSize: 52,
    smallestFontSize: 52,
  });
  drawTextLine(context, {
    text: team.winCount,
    x: winCountRight,
    baselineY: rowTop + 74,
    maxWidth: winCountWidth,
    align: "right",
    color: palette.subtleText,
    weight: 500,
    largestFontSize: 34,
    smallestFontSize: 28,
  });

  const namesLine = {
    x: namesLeft,
    maxWidth: winCountRight - winCountWidth - namesLeft,
    align: "left" as const,
  };
  drawTextLine(context, {
    ...namesLine,
    text: team.teamName,
    baselineY: rowTop + 58,
    color: palette.text,
    weight: 600,
    largestFontSize: 42,
    smallestFontSize: 32,
  });
  drawTextLine(context, {
    ...namesLine,
    text: team.playerNames,
    baselineY: rowTop + 98,
    color: palette.subtleText,
    weight: 500,
    largestFontSize: 32,
    smallestFontSize: 26,
  });
}

function drawFooter(
  context: CanvasRenderingContext2D,
  palette: Palette,
  footer: string,
) {
  const baselineY = IMAGE_HEIGHT - 58;
  drawTextLine(context, {
    text: "Pétankup",
    x: SIDE_MARGIN,
    baselineY,
    maxWidth: 300,
    align: "left",
    color: palette.text,
    weight: TITLE_WEIGHT,
    largestFontSize: 44,
    smallestFontSize: 44,
  });
  drawTextLine(context, {
    text: footer,
    x: IMAGE_WIDTH - SIDE_MARGIN,
    baselineY,
    maxWidth: 600,
    align: "right",
    color: palette.subtleText,
    weight: 500,
    largestFontSize: 32,
    smallestFontSize: 24,
  });
}

function drawTextLine(context: CanvasRenderingContext2D, line: TextLine) {
  const useFontSize = (fontSize: number) => {
    context.font = `${line.weight} ${fontSize}px "${IMAGE_FONT}", sans-serif`;
    // Titres serrés, comme à l'écran. Un navigateur ancien ignore ce réglage.
    context.letterSpacing =
      line.weight === TITLE_WEIGHT ? `${-0.03 * fontSize}px` : "0px";
  };
  const fitted = fitTextOnOneLine({
    text: line.text,
    maxWidth: line.maxWidth,
    largestFontSize: line.largestFontSize,
    smallestFontSize: line.smallestFontSize,
    measureWidth: (text, fontSize) => {
      useFontSize(fontSize);
      return context.measureText(text).width;
    },
  });
  useFontSize(fitted.fontSize);
  context.textAlign = line.align;
  context.fillStyle = line.color;
  context.fillText(fitted.text, line.x, line.baselineY);
}

function exportAsPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("L'image n'a pas pu être créée."));
      else resolve(blob);
    }, "image/png");
  });
}
