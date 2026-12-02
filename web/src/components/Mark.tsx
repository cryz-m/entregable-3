type MarkProps = {
  size?: "small" | "large";
};

export default function Mark({ size = "small" }: MarkProps) {
  return (
    <span className={`brand ${size === "large" ? "brand-large" : ""}`}>
      <span className="brand-mark" aria-hidden="true">
        <img src={`${import.meta.env.BASE_URL}pieces/ln.svg`} alt="" />
      </span>
      <span className="brand-word">
        Gambito
        <em>club de ajedrez</em>
      </span>
    </span>
  );
}
