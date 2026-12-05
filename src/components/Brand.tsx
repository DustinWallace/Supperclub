export function Brand({ href = "#planner" }: { href?: string }) {
  return (
    <a className="brand" href={href}>
      <span className="mark" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      Supperclub<span className="dot">.</span>
    </a>
  );
}
