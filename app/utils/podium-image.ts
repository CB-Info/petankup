export type FittedText = { text: string; fontSize: number };

type TextFitting = {
  text: string;
  maxWidth: number;
  largestFontSize: number;
  smallestFontSize: number;
  measureWidth: (text: string, fontSize: number) => number;
};

// Fait tenir un texte sur une ligne : on réduit d'abord sa taille, puis, au plus
// petit, on le coupe avec « … ».
export function fitTextOnOneLine({
  text,
  maxWidth,
  largestFontSize,
  smallestFontSize,
  measureWidth,
}: TextFitting): FittedText {
  for (let fontSize = largestFontSize; fontSize >= smallestFontSize; fontSize--) {
    if (measureWidth(text, fontSize) <= maxWidth) return { text, fontSize };
  }
  // Par caractères affichés, pour ne pas couper un accent ou un emoji en deux.
  const characters = Array.from(text);
  let shortenedText: string;
  do {
    characters.pop();
    shortenedText = `${characters.join("").trimEnd()}…`;
  } while (
    characters.length > 0 &&
    measureWidth(shortenedText, smallestFontSize) > maxWidth
  );
  return { text: shortenedText, fontSize: smallestFontSize };
}
