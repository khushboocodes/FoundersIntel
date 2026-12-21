import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import App from "./App";

describe("FoundersIntel App", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, "", "/");
  });

  it("renders the animated landing page with interactive services and navigates to sign in", async () => {
    render(<App />);
    expect(
      await screen.findByText(/Every core startup function, connected to one brain/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /AI CFO/i }));
    expect(screen.getByText(/Forecasts that react to every decision/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Raise \$4M Seed/i }));
    expect(screen.getByText(/20% dilution/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /^Sign in$/i })[0]);
    expect(await screen.findByText(/Sign in to FoundersIntel/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Create Account/i }));
    expect(screen.getByText(/Create your FoundersIntel account/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));
    fireEvent.click(screen.getByRole("button", { name: /Forgot password\?/i }));
    expect(screen.getByText(/Reset your password/i)).toBeInTheDocument();
  });

  it("validates login form inputs before submitting", async () => {
    window.history.pushState({}, "", "/login");
    render(<App />);
    await screen.findByText(/Sign in to FoundersIntel/i);
    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));
    expect(screen.getByText(/Please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 4 characters/i)).toBeInTheDocument();
  });
});
