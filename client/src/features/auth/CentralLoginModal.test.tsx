import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCall } from "@/stores/call";
import type { Profile } from "@/types/roles";
import { CentralLoginModal } from "./CentralLoginModal";

vi.mock("@/lib/accounts/central", () => ({
  centralComplete: vi.fn(),
  centralStart: vi.fn(),
  clearLegacyCentralSession: vi.fn(),
  navigateCentralWindow: vi.fn(),
  openCentralWindow: vi.fn(),
  waitForCentralCode: vi.fn(),
}));
vi.mock("@/lib/runtime", () => ({ signInWithCentral: vi.fn() }));

const guest: Profile = {
  id: null,
  userName: "visita",
  owner: false,
  guest: true,
  roles: [],
  permissions: [],
};

const account: Profile = {
  ...guest,
  id: "conta-1",
  userName: "marina",
  guest: false,
};

describe("CentralLoginModal", () => {
  beforeEach(() => {
    useCall.setState({
      authenticated: true,
      profile: guest,
      authenticationError: null,
    });
  });

  it("keeps the official login open for a guest session", () => {
    const onClose = vi.fn();
    render(<CentralLoginModal open onClose={onClose} />);

    expect(screen.getByTestId("central-login-modal")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes when there is already a real account", () => {
    useCall.setState({ profile: account });
    const onClose = vi.fn();
    render(<CentralLoginModal open onClose={onClose} />);

    expect(onClose).toHaveBeenCalled();
  });
});
