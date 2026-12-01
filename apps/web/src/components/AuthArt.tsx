import { Icon } from "./ui";

export function AuthArt() {
  return (
    <section className="art">
      <div className="logo" style={{ padding: 0 }}>
        <span className="mark" style={{ color: "#14263D" }}><Icon name="logo" /></span>
        <div><b>Lendina</b><small>Lending with care</small></div>
      </div>
      <div>
        <h2>Run your lending business from one place.</h2>
        <p>Borrowers, loans, repayments and arrears, with every figure calculated for you and every action recorded.</p>
        <ul>
          <li>Flat and reducing-balance loans with automatic schedules</li>
          <li>Late payments, penalties and early warnings</li>
          <li>Roles for admins, loan officers and cashiers</li>
          <li>Reports you can download for your accountant</li>
        </ul>
      </div>
      <p className="sub" style={{ color: "#9fb0c6" }}>Named after Edina.</p>
    </section>
  );
}
