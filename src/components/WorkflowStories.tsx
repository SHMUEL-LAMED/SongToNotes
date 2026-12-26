import { ArrowLeft } from "lucide-react";
import { memo, type CSSProperties } from "react";
import { findTool } from "../lib/tools";
import { WORKFLOWS } from "../lib/workflows";
import { warmTool } from "../lib/warm";
import { Button, SectionHead } from "../ui";

/** How high each step's note sits on the staff, in half-spaces from the bottom line: every route has a little tune of its own. */
const TUNES = [
  [1, 4, 6, 3],
  [2, 6, 4, 5],
  [6, 3, 5, 2],
  [0, 3, 5, 7],
  [5, 2, 4, 6],
  [2, 5, 3, 6],
];

/**
 * The routes: one staff per job. Each step is a note on it that opens its
 * tool, read in order like a bar of music, and a button starts at the first.
 */
export const WorkflowStories = memo(function WorkflowStories({
  onOpen,
  disabledTools,
}: {
  onOpen: (id: string) => void;
  /** Tools the admin area switched off: their steps stay in the route, but do not open. */
  disabledTools: string[];
}) {
  // A step whose tool is hidden drops out and the rest are numbered without
  // it; a route with no step left drops out the same way.
  const flows = WORKFLOWS.map((flow) => ({
    ...flow,
    steps: flow.steps.flatMap((step) => {
      const tool = findTool(step.tool);
      return tool ? [{ ...step, tool }] : [];
    }),
  })).filter((flow) => flow.steps.length > 0);
  if (flows.length === 0) return null;

  return (
    <section className="routes" aria-labelledby="flows-title">
      <SectionHead id="flows-title" title="משימה אחת, כמה כלים ברצף">
        <p>קוראים כמו שורת תווים. כל תו פותח את הכלי של השלב שלו.</p>
      </SectionHead>

      <ul className="routes-list">
        {flows.map((flow, flowIndex) => {
          const first = flow.steps[0].tool;
          const firstOff = disabledTools.includes(first.id);
          const tune = TUNES[flowIndex % TUNES.length];
          return (
            <li key={flow.id} className="route" style={{ "--accent-hue": flow.hue } as CSSProperties}>
              <div className="route-head">
                <h3>{flow.title}</h3>
                <p>{flow.description}</p>
                <Button
                  variant="primary"
                  className="route-start"
                  disabled={firstOff}
                  onClick={() => onOpen(first.id)}
                  aria-label={`להתחיל את „${flow.title}”`}
                >
                  להתחיל <ArrowLeft size={16} aria-hidden="true" />
                </Button>
              </div>
              <ol className="route-staff" style={{ "--steps": flow.steps.length } as CSSProperties}>
                {flow.steps.map((step, stepIndex) => {
                  const off = disabledTools.includes(step.tool.id);
                  const Icon = step.tool.icon;
                  const high = tune[stepIndex % tune.length];
                  return (
                    <li
                      key={step.tool.id}
                      className={high >= 4 ? "is-high" : undefined}
                      style={{ "--accent-hue": step.tool.hue, "--at": high, "--i": stepIndex } as CSSProperties}
                    >
                      <button type="button" className="route-step" disabled={off} onClick={() => onOpen(step.tool.id)} onPointerEnter={() => warmTool(step.tool.id)}>
                        <span className="route-note" aria-hidden="true">
                          <span className="note-head">
                            <Icon size={22} />
                          </span>
                        </span>
                        <span className="route-step-text">
                          <b>{step.label}</b>
                          <small>{off ? `${step.tool.title} · מכובה זמנית` : step.tool.title}</small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </li>
          );
        })}
      </ul>
    </section>
  );
});
