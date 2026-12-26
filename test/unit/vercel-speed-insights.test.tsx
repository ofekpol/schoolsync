import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VercelSpeedInsights } from "@/components/VercelSpeedInsights";

type BeforeSend = (event: { type: string; url: string }) => { url: string };

const INVITE_EVENT = { type: "pageview", url: "https://schoolsync.example/invite/secret" };

vi.mock("@vercel/analytics/next", () => ({
  Analytics: ({ beforeSend }: { beforeSend: BeforeSend }) => (
    <div data-testid="analytics">{beforeSend(INVITE_EVENT).url}</div>
  ),
}));

vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: ({ beforeSend }: { beforeSend: BeforeSend }) => (
    <div data-testid="speed-insights">{beforeSend(INVITE_EVENT).url}</div>
  ),
}));

const initialVercel = process.env.VERCEL;

afterEach(() => {
  cleanup();
  if (initialVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = initialVercel;
});

describe("VercelSpeedInsights", () => {
  it("does not request Vercel analytics from a local production server", () => {
    delete process.env.VERCEL;

    render(<VercelSpeedInsights />);

    expect(screen.queryByTestId("speed-insights")).not.toBeInTheDocument();
  });

  it("keeps Vercel analytics enabled on Vercel", () => {
    process.env.VERCEL = "1";

    render(<VercelSpeedInsights />);

    expect(screen.getByTestId("speed-insights")).toBeInTheDocument();
  });

  it("redacts secret links before either script reports them", () => {
    process.env.VERCEL = "1";

    render(<VercelSpeedInsights />);

    expect(screen.getByTestId("analytics")).toHaveTextContent(/^https:\/\/schoolsync\.example\/invite$/);
    expect(screen.getByTestId("speed-insights")).toHaveTextContent(/^https:\/\/schoolsync\.example\/invite$/);
  });
});
