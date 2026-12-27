import Link from "next/link";

export default function NotFound() {
  return (
    <main className="veil solid">
      <section className="problem"><h1>There is no such room on this floor</h1><p>Room codes have five letters. Check the link, or ask for a new one.</p><Link className="btn btn-main" href="/">Back to the lift</Link></section>
    </main>
  );
}
