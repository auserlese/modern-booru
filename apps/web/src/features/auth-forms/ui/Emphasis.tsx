/** Renders a message whose bold parts are written `[[like this]]`, so translations decide where the bold goes. */
export function Emphasis({ text }: { text: string }) {
  return text.split(/\[\[(.*?)\]\]/).map((part, index) =>
    index % 2 === 1 ? (
      <b key={part + String(index)}>{part}</b>
    ) : (
      part
    )
  );
}
