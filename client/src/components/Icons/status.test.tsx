import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CameraIcon } from "./camera";
import { MicIcon } from "./mic";
import { PhoneIcon } from "./phone";
import { ScreenIcon } from "./screen";
import { StatusIcons } from "./status";

const svgOf = (container: HTMLElement) => container.querySelector("svg")?.innerHTML;

describe("StatusIcons", () => {
  it("uses the same microphone drawing as the muted button", () => {
    const status = render(<StatusIcons muted />);
    const button = render(<MicIcon isMuted />);
    expect(svgOf(status.container)).toBe(svgOf(button.container));
  });

  it("uses the same headset drawing as the deafened button, with the slash", () => {
    const status = render(<StatusIcons deafened />);
    const button = render(<PhoneIcon isMuted />);
    expect(svgOf(status.container)).toBe(svgOf(button.container));
    expect(status.container.querySelector(".slash")).not.toBeNull();
  });

  it("uses the button screen drawing and shows both statuses together", () => {
    const status = render(<StatusIcons muted sharing />);
    const button = render(<ScreenIcon sharing />);
    expect(status.container.querySelectorAll("svg")).toHaveLength(2);
    expect(svgOf(status.container)).toBe(svgOf(button.container));
  });

  it("uses the camera button drawing and combines with screen and audio", () => {
    const status = render(<StatusIcons muted sharing camera />);
    const button = render(<CameraIcon />);
    const icons = [...status.container.querySelectorAll("svg")];
    expect(icons).toHaveLength(3);
    expect(icons[1]?.innerHTML).toBe(
      button.container.querySelector("svg")?.innerHTML,
    );
  });

  it("renders nothing when the person has no visible status", () => {
    const status = render(<StatusIcons />);
    expect(status.container.querySelector("svg")).toBeNull();
  });
});
