import Load from "@/ui/Load";

export default function Page() {
  return (
    <>
      <Load />
      <noscript>
        <div className="loading"><p className="wordmark">CodeLafda</p><p>This is a 3D game, so it needs JavaScript. Switch it on and reload the page.</p></div>
      </noscript>
    </>
  );
}
