"use client";
import dynamic from "next/dynamic";

/** The game needs a canvas and the visitor's own settings, so it only exists in the browser. */
const Game = dynamic(() => import("./Game"), { ssr: false, loading: () => <div className="loading" role="status"><p className="wordmark">CodeLafda</p><p>Opening the office</p><i><b style={{ transform: "scaleX(0)" }} /></i></div> });
export default function Load({ code }: { code?: string }) { return <Game code={code} />; }
