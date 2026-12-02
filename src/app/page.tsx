import styles from "./page.module.css";

export default function Home() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <h1>FairHouse</h1>
        <p className={styles.tagline}>
          Fair shares for shared houses, with the reasoning visible.
        </p>
        <p>
          FairHouse splits the monthly bills for people sharing a rented house
          where rooms are not equal: shared or single, with or without air
          conditioning. Everyone sees not just what they pay, but why.
        </p>
        <p className={styles.status}>Built for the ILMUcode: Jom Bina hackathon.</p>
      </main>
    </div>
  );
}
