"use client";
// Las doce van aparte del resto: si algo de ellas falla en este celular se van solas, y la credencial y su QR siguen ahí.
import { Component, type ReactNode } from "react";
import { PassMidnight, type PassMidnightProps } from "./PassMidnight.tsx";

class Apart extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

export const MidnightApart = (props: PassMidnightProps) => (
  <Apart>
    <PassMidnight {...props} />
  </Apart>
);
