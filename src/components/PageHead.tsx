import Icon from "./Icon";

/** Title bar for every page that isn't a home screen: back arrow + name. */
export default function PageHead({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="page-head">
      <button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="back" /></button>
      <h1>{title}</h1>
    </header>
  );
}
