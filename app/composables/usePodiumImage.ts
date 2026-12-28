import { listBouleGradientStops } from "../utils/boule-gradients";
import { fitTextOnOneLine } from "../utils/podium-image";
import type { PodiumImageContent, PodiumImageTeam } from "../utils/podium-image";
import type { BouleTone } from "../components/BouleAvatar.vue";

// Dessine l'image du podium sur le téléphone : rien ne part vers un serveur.
// Toutes les mesures sont en pixels de l'image.
const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;
const SIDE_MARGIN = 72;
const CENTER_X = IMAGE_WIDTH / 2;
const CONTENT_WIDTH = IMAGE_WIDTH - 2 * SIDE_MARGIN;

const CHAMPIONS_BOULE = { centerY: 455, diameter: 290 };
const RUNNER_UP_ROW = { firstTop: 868, height: 122, gap: 18 };

const TITLE_FONT = "Archivo";
const BODY_FONT = "Hanken Grotesk";

// Tracés de l'icône « trophy » de Lucide, la même qu'à l'écran (grille de 24).
const TROPHY_PATHS = [
  "M10 14.66V17a1 1 0 0 1-1 1a2 2 0 0 0-2 2v2m7-7.34V17a1 1 0 0 0 1 1a2 2 0 0 1 2 2v2m.916-12H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3M4 22h16",
  "M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z",
  "M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3",
];
const TROPHY_GRID_SIZE = 24;

type Palette = Record<
  "navyMid" | "navy" | "navyDeep" | "cream" | "onNavy" | "gold" | "goldGlow",
  string
>;

type TextLine = {
  text: string;
  x: number;
  baselineY: number;
  maxWidth: number;
  align: CanvasTextAlign;
  color: string;
  font: string;
  weight: number;
  largestFontSize: number;
  smallestFontSize: number;
};

export function usePodiumImage() {
  return { drawPodiumImage };
}

async function drawPodiumImage(content: PodiumImageContent): Promise<Blob> {
  await loadImageFonts(content);
  const canvas = document.createElement("canvas");
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("L'image n'a pas pu être dessinée.");

  const palette = readPalette();
  drawBackground(context, palette);
  // Les champions d'abord : leur halo passe ainsi derrière le titre.
  const [champions, ...runnersUp] = content.teams;
  if (champions) drawChampions(context, palette, champions);
  drawHeading(context, palette, content.tournamentName);
  runnersUp.forEach((team, rowIndex) =>
    drawRunnerUp(context, palette, team, rowIndex),
  );
  drawFooter(context, palette, content.footer);
  return exportAsPng(canvas);
}

// Un canvas n'attend pas les polices : non chargées, il écrirait avec une autre.
// Le texte est donné, car une police est découpée par jeux de caractères. Si le
// réseau manque, l'image reste lisible avec la police du téléphone.
async function loadImageFonts(content: PodiumImageContent): Promise<void> {
  const writtenText = `CHAMPIONS PÉTANKUP 123 … ${JSON.stringify(content)}`;
  await Promise.allSettled([
    document.fonts.load(`800 40px "${TITLE_FONT}"`, writtenText),
    document.fonts.load(`900 40px "${TITLE_FONT}"`, writtenText),
    document.fonts.load(`500 40px "${BODY_FONT}"`, writtenText),
    document.fonts.load(`600 40px "${BODY_FONT}"`, writtenText),
  ]);
}

// Les couleurs viennent de la charte (main.css), jamais d'une copie.
function readPalette(): Palette {
  const rootStyle = getComputedStyle(document.documentElement);
  const readVariable = (name: string) => rootStyle.getPropertyValue(name).trim();
  return {
    navyMid: readVariable("--pk-navy-mid"),
    navy: readVariable("--pk-navy"),
    navyDeep: readVariable("--pk-navy-deep"),
    cream: readVariable("--pk-cream"),
    onNavy: readVariable("--pk-on-navy"),
    gold: readVariable("--color-gold-500"),
    goldGlow: readVariable("--pk-gold-rgb").split(" ").join(", "),
  };
}

// Même dégradé que --pk-grad-podium : une ellipse, donc un cercle étiré.
function drawBackground(context: CanvasRenderingContext2D, palette: Palette) {
  const horizontalRadius = IMAGE_WIDTH * 1.2;
  const verticalRadius = IMAGE_HEIGHT * 0.6;
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, horizontalRadius);
  gradient.addColorStop(0, palette.navyMid);
  gradient.addColorStop(0.5, palette.navy);
  gradient.addColorStop(1, palette.navyDeep);
  context.save();
  context.translate(CENTER_X, 0);
  context.scale(1, verticalRadius / horizontalRadius);
  context.fillStyle = gradient;
  const heightBeforeScaling = IMAGE_HEIGHT * (horizontalRadius / verticalRadius);
  context.fillRect(-CENTER_X, 0, IMAGE_WIDTH, heightBeforeScaling);
  context.restore();
}

function drawHeading(
  context: CanvasRenderingContext2D,
  palette: Palette,
  tournamentName: string,
) {
  const centeredLine = {
    x: CENTER_X,
    maxWidth: CONTENT_WIDTH,
    align: "center" as const,
    font: TITLE_FONT,
  };
  drawTextLine(context, {
    ...centeredLine,
    text: tournamentName.toLocaleUpperCase("fr-FR"),
    baselineY: 108,
    color: palette.gold,
    weight: 800,
    largestFontSize: 36,
    smallestFontSize: 26,
  });
  drawTextLine(context, {
    ...centeredLine,
    text: "CHAMPIONS",
    baselineY: 240,
    color: palette.cream,
    weight: 900,
    largestFontSize: 140,
    smallestFontSize: 100,
  });
}

function drawChampions(
  context: CanvasRenderingContext2D,
  palette: Palette,
  champions: PodiumImageTeam,
) {
  const { centerY, diameter } = CHAMPIONS_BOULE;
  drawGoldenGlow(context, palette, centerY, diameter);
  drawBoule(context, "gold", CENTER_X, centerY, diameter);
  drawTrophy(context, palette, CENTER_X, centerY, 130);
  const centeredLine = {
    x: CENTER_X,
    maxWidth: CONTENT_WIDTH,
    align: "center" as const,
  };
  drawTextLine(context, {
    ...centeredLine,
    text: champions.teamName,
    baselineY: 714,
    color: palette.cream,
    font: TITLE_FONT,
    weight: 800,
    largestFontSize: 72,
    smallestFontSize: 44,
  });
  drawTextLine(context, {
    ...centeredLine,
    text: champions.playerNames,
    baselineY: 780,
    color: palette.onNavy,
    font: BODY_FONT,
    weight: 600,
    largestFontSize: 38,
    smallestFontSize: 28,
  });
}

function drawGoldenGlow(
  context: CanvasRenderingContext2D,
  palette: Palette,
  centerY: number,
  bouleDiameter: number,
) {
  const glowRadius = bouleDiameter * 1.1;
  const glow = context.createRadialGradient(
    CENTER_X, centerY, bouleDiameter / 2,
    CENTER_X, centerY, glowRadius,
  );
  glow.addColorStop(0, `rgba(${palette.goldGlow}, 0.4)`);
  glow.addColorStop(1, `rgba(${palette.goldGlow}, 0)`);
  context.fillStyle = glow;
  context.fillRect(
    CENTER_X - glowRadius, centerY - glowRadius,
    glowRadius * 2, glowRadius * 2,
  );
}

function drawRunnerUp(
  context: CanvasRenderingContext2D,
  palette: Palette,
  team: PodiumImageTeam,
  rowIndex: number,
) {
  const { firstTop, height, gap } = RUNNER_UP_ROW;
  const top = firstTop + rowIndex * (height + gap);
  const bouleDiameter = 76;
  const bouleCenterX = SIDE_MARGIN + 28 + bouleDiameter / 2;
  const textLeft = SIDE_MARGIN + 128;

  context.fillStyle = "rgba(255, 255, 255, 0.07)";
  context.beginPath();
  context.roundRect(SIDE_MARGIN, top, CONTENT_WIDTH, height, 28);
  context.fill();

  drawBoule(context, medalTone(team.rank), bouleCenterX, top + height / 2, bouleDiameter);
  drawTextLine(context, {
    text: String(team.rank),
    x: bouleCenterX,
    baselineY: top + height / 2 + 12,
    maxWidth: bouleDiameter,
    align: "center",
    color: palette.navy,
    font: TITLE_FONT,
    weight: 800,
    largestFontSize: 34,
    smallestFontSize: 34,
  });

  const leftAlignedLine = {
    x: textLeft,
    maxWidth: IMAGE_WIDTH - SIDE_MARGIN - 28 - textLeft,
    align: "left" as const,
  };
  drawTextLine(context, {
    ...leftAlignedLine,
    text: team.teamName,
    baselineY: top + 55,
    color: palette.cream,
    font: TITLE_FONT,
    weight: 800,
    largestFontSize: 38,
    smallestFontSize: 30,
  });
  drawTextLine(context, {
    ...leftAlignedLine,
    text: team.playerNames,
    baselineY: top + 95,
    color: palette.onNavy,
    font: BODY_FONT,
    weight: 500,
    largestFontSize: 30,
    smallestFontSize: 26,
  });
}

function drawFooter(
  context: CanvasRenderingContext2D,
  palette: Palette,
  footer: string,
) {
  const baselineY = IMAGE_HEIGHT - 64;
  drawTextLine(context, {
    text: "PÉTANKUP",
    x: SIDE_MARGIN,
    baselineY,
    maxWidth: 300,
    align: "left",
    color: palette.cream,
    font: TITLE_FONT,
    weight: 900,
    largestFontSize: 40,
    smallestFontSize: 40,
  });
  drawTextLine(context, {
    text: footer,
    x: IMAGE_WIDTH - SIDE_MARGIN,
    baselineY,
    maxWidth: 600,
    align: "right",
    color: palette.onNavy,
    font: BODY_FONT,
    weight: 600,
    largestFontSize: 30,
    smallestFontSize: 24,
  });
}

function drawTextLine(context: CanvasRenderingContext2D, line: TextLine) {
  const useFontSize = (fontSize: number) => {
    context.font = `${line.weight} ${fontSize}px "${line.font}", sans-serif`;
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

// Même recette que BouleAvatar : lumière en haut à gauche, ombre portée dessous.
function drawBoule(
  context: CanvasRenderingContext2D,
  tone: BouleTone,
  centerX: number,
  centerY: number,
  diameter: number,
) {
  const radius = diameter / 2;
  const lightX = centerX - diameter * 0.16;
  const lightY = centerY - diameter * 0.22;
  const distanceToFarthestCorner = diameter * Math.hypot(0.66, 0.72);
  const gradient = context.createRadialGradient(
    lightX, lightY, 0,
    lightX, lightY, distanceToFarthestCorner,
  );
  for (const { color, offset } of listBouleGradientStops(tone)) {
    gradient.addColorStop(offset, color);
  }
  context.save();
  context.shadowColor = "rgba(0, 0, 0, 0.35)";
  context.shadowBlur = diameter * 0.12;
  context.shadowOffsetY = diameter * 0.05;
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(centerX, centerY, radius, 0, 2 * Math.PI);
  context.fill();
  context.restore();
}

function drawTrophy(
  context: CanvasRenderingContext2D,
  palette: Palette,
  centerX: number,
  centerY: number,
  size: number,
) {
  context.save();
  context.translate(centerX - size / 2, centerY - size / 2);
  context.scale(size / TROPHY_GRID_SIZE, size / TROPHY_GRID_SIZE);
  context.strokeStyle = palette.navy;
  context.lineWidth = 2;
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const path of TROPHY_PATHS) context.stroke(new Path2D(path));
  context.restore();
}

function exportAsPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("L'image n'a pas pu être créée."));
      else resolve(blob);
    }, "image/png");
  });
}
