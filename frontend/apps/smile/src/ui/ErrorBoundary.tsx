import { Component, type ErrorInfo, type ReactNode } from "react";
import { track } from "../lib/analytics";

/** Keeps a failure in one part (e.g. the 3D stage) from taking down the rest of the site. */
export class ErrorBoundary extends Component<{ fallback: (retry: () => void) => ReactNode; kind: string; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
    track("render_error", { kind: this.props.kind });
  }
  override render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children;
  }
}
