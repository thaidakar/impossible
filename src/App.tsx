import * as React from "react";
import { ClassicGame } from "./Components/ClassicGame";
import { RunMode } from "./Components/run/RunMode";
import { loadMode, saveMode } from "./Logic/run/persist";

export const App = () => {
  const [mode, setMode] = React.useState<"classic" | "run">(() => loadMode());

  const playClassic = React.useCallback(() => {
    saveMode("classic");
    setMode("classic");
  }, []);

  const playRun = React.useCallback(() => {
    saveMode("run");
    setMode("run");
  }, []);

  if (mode === "run") {
    return <RunMode onClassic={playClassic} />;
  }

  return <ClassicGame onPlayRun={playRun} />;
};
