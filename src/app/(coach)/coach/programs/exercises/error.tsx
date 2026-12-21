"use client";
export default function ErrorState({reset}: {reset:()=>void}) {
  return <div role="alert"><p>לא הצלחנו לטעון את מאגר התרגילים.</p>
    <button className="btn btn--quiet" onClick={reset}>ניסיון נוסף</button></div>;
}
