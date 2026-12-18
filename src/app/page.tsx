import { T } from "@/lib/i18n";
import { TopBar } from "@/components/topbar";
import { Composer } from "@/components/home/composer";
import { Shelf } from "@/components/home/shelf";
import { YourWorlds } from "@/components/home/your-worlds";

export default function Home() {
  return (
    <div className="m-app">
      <TopBar />
      <main className="m-home">
        <section className="m-hero">
          <p className="label"><T k="home.kicker" /></p>
          <h1 className="display m-hero-q"><T k="home.question" /></h1>
          <p className="m-hero-jp jp"><T k="home.echo" /></p>
          <Composer />
          <p className="m-hero-note muted"><T k="home.note" /></p>
        </section>
        <Shelf />
        <YourWorlds />
      </main>
      <footer className="m-footer">
        <span className="display">Moshimo</span>
        <span className="muted"><T k="footer.tag" /></span>
      </footer>
    </div>
  );
}
