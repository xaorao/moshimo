import { T } from "@/lib/i18n";
import { TopBar } from "@/components/topbar";
import { Composer } from "@/components/home/composer";
import { Shelf } from "@/components/home/shelf";
import { YourWorlds } from "@/components/home/your-worlds";
import { Reel } from "@/components/home/reel";
import Link from "next/link";

const REPO = "https://github.com/xaorao/moshimo";

export default function Home() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <section className="m-hero">
          <div className="m-hero-top">
            <div>
              <p className="label"><T k="home.kicker" /></p>
              <h1 className="display m-hero-q"><T k="home.question" /></h1>
              <p className="m-hero-jp jp"><T k="home.echo" /></p>
            </div>
            <Reel />
          </div>
          <Composer />
          <p className="m-hero-note muted"><T k="home.note" /></p>
        </section>
        <Shelf />
        <section className="m-open" aria-labelledby="open-h">
          <div className="m-section-head">
            <h2 id="open-h" className="display"><T k="open.title" /></h2>
          </div>
          <div className="m-open-grid">
            <div>
              <h3 className="m-open-h"><T k="open.keyTitle" /></h3>
              <p className="muted"><T k="open.keyText" /></p>
              <Link className="btn" href="/settings"><T k="open.keyAction" /></Link>
            </div>
            <div>
              <h3 className="m-open-h"><T k="open.codeTitle" /></h3>
              <p className="muted"><T k="open.codeText" /></p>
              <a className="btn" href={REPO} target="_blank" rel="noreferrer"><T k="open.codeAction" /></a>
            </div>
          </div>
        </section>
        <YourWorlds />
      </main>
      <footer className="m-footer">
        <span className="display">Moshimo</span>
        <span className="muted"><T k="footer.tag" /></span>
        <a className="m-footer-link" href={REPO} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </div>
  );
}
