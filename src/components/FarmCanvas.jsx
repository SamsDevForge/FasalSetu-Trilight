import { Component, useCallback, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { WebGLRenderer } from 'three';
import './FarmCanvas.css';

class SceneBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function ContextWatcher({ onLostChange }) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event) => {
      event.preventDefault();
      onLostChange(true);
    };
    const restored = () => {
      // Three rebuilds renderer state on restoration, including the shadow map.
      gl.shadowMap.needsUpdate = true;
      invalidate();
      onLostChange(false);
    };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    if (gl.getContext().isContextLost()) onLostChange(true);
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl, invalidate, onLostChange]);

  return null;
}

function ScenePreview({ lost = false, onRetry }) {
  return (
    <div className="farm-scene-preview">
      <img src="/farm-twin-preview.svg" alt="" />
      <div className="farm-scene-preview__message">
        <span role="status">{lost ? '3D paused. Showing a static farm preview.' : '3D unavailable. Showing a static farm preview.'}</span>
        <button type="button" onClick={onRetry}>Retry 3D</button>
      </div>
    </div>
  );
}

function SceneAttempt({ children, gl: rendererOptions, onRetry, ...canvasProps }) {
  const [lost, setLost] = useState(false);
  const [failed, setFailed] = useState(false);
  const createRenderer = useCallback((defaults) => {
    try {
      return new WebGLRenderer({ ...defaults, ...rendererOptions });
    } catch {
      queueMicrotask(() => setFailed(true));
      // Fiber awaits the renderer. Don't let it try the same unavailable GPU again
      // while React replaces this Canvas with the fallback.
      return new Promise(() => {});
    }
  }, [rendererOptions]);
  const fallback = <ScenePreview onRetry={onRetry} />;

  if (failed) return fallback;
  return (
    <SceneBoundary fallback={fallback}>
      <Canvas {...canvasProps} gl={createRenderer} fallback={fallback}>
        <ContextWatcher onLostChange={setLost} />
        {children}
      </Canvas>
      {lost && <ScenePreview lost onRetry={onRetry} />}
    </SceneBoundary>
  );
}

export default function FarmCanvas(props) {
  const [attempt, setAttempt] = useState(0);

  return (
    <div className="farm-scene-frame" style={{ position: 'absolute' }}>
      <SceneAttempt key={attempt} {...props} onRetry={() => setAttempt((value) => value + 1)} />
    </div>
  );
}
