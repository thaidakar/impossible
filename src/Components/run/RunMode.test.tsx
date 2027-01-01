import * as React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { render } from "../../test-utils";
import { createRun, saveMode, saveRun } from "../../Logic/run";
import { displayName } from "../../Logic/Deck";
import { RunMode } from "./RunMode";

const veiledRun = () => {
  const run = createRun(9);
  return {
    ...run,
    blind: {
      ...run.blind,
      bossId: "veil" as const,
      board: run.blind.board.map((row, ridx) =>
        row.map(card => ({ ...card, faceDown: ridx < run.blind.board.length - 1 }))
      ),
    },
  };
};

describe("RunMode guards", () => {
  beforeEach(() => {
    localStorage.clear();
    saveMode("run");
  });

  it("does not leak face-down Veil cards through aria labels", () => {
    saveRun(veiledRun());
    render(<RunMode onClassic={() => undefined} />);
    expect(screen.getAllByLabelText("face-down card").length).toBeGreaterThan(0);
    const hidden = veiledRun().blind.board[0][0];
    expect(screen.queryByLabelText(`${displayName(hidden.val)} ${hidden.suite}`)).not.toBeInTheDocument();
  });

  it("does not deal on Space while the run menu is open", () => {
    const run = createRun(11);
    saveRun(run);
    render(<RunMode onClassic={() => undefined} />);
    fireEvent.click(screen.getByLabelText("Run menu"));
    const before = screen.getByText(/Deal ·/).textContent;
    fireEvent.keyDown(document, { key: " " });
    expect(screen.getByText(/Deal ·/).textContent).toBe(before);
  });

  it("swallows the click that follows a long-press inspect", () => {
    jest.useFakeTimers();
    const run = createRun(13);
    saveRun(run);
    render(<RunMode onClassic={() => undefined} />);
    const card = run.blind.board[3][0];
    const button = screen.getByLabelText(`${displayName(card.val)} ${card.suite}`);
    fireEvent.pointerDown(button);
    act(() => {
      jest.advanceTimersByTime(450);
    });
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(screen.getByText("0")).toBeInTheDocument();
    jest.useRealTimers();
  });

  afterEach(() => {
    saveMode("classic");
    localStorage.clear();
  });
});
