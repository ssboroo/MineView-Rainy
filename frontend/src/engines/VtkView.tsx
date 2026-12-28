import { useEffect, useRef } from "react";

export default function VtkView({ gradeField }: { gradeField: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      try {
      await import("@kitware/vtk.js/Rendering/Profiles/Volume");
      const vtkFullScreenRenderWindow = (await import("@kitware/vtk.js/Rendering/Misc/FullScreenRenderWindow")).default;
      const vtkImageData = (await import("@kitware/vtk.js/Common/DataModel/ImageData")).default;
      const vtkDataArray = (await import("@kitware/vtk.js/Common/Core/DataArray")).default;
      const vtkVolume = (await import("@kitware/vtk.js/Rendering/Core/Volume")).default;
      const vtkVolumeMapper = (await import("@kitware/vtk.js/Rendering/Core/VolumeMapper")).default;
      const vtkColorTransferFunction = (await import("@kitware/vtk.js/Rendering/Core/ColorTransferFunction")).default;
      const vtkPiecewiseFunction = (await import("@kitware/vtk.js/Common/DataModel/PiecewiseFunction")).default;
      if (!ref.current || disposed) return;
      const full = vtkFullScreenRenderWindow.newInstance({ container: ref.current, background: [0.03, 0.06, 0.11] });
      const release = () => {
        const interactor = full.getInteractor();
        interactor?.unbindEvents?.();
        interactor?.setEnabled?.(false);
        full.delete();
      };
      cleanup = release;
      const volumeRes = await fetch(`/api/v1/datasets/openpit-blocks/volume?gradeField=${gradeField === "lithology" ? "cu" : gradeField}`);
      if (!volumeRes.ok) throw new Error("Volume dataset unavailable");
      const volumeData = await volumeRes.json();
      if (disposed) {
        release();
        return;
      }
      const image = vtkImageData.newInstance();
      image.setDimensions([volumeData.size, volumeData.size, volumeData.size] as [number, number, number]);
      image.setSpacing([1, 1, 1] as [number, number, number]);
      const scalars = vtkDataArray.newInstance({ name: "grade", values: Float32Array.from(volumeData.values) });
      image.getPointData().setScalars(scalars);
      const mapper = vtkVolumeMapper.newInstance();
      mapper.setInputData(image);
      const actor = vtkVolume.newInstance();
      actor.setMapper(mapper);
      const ctfun = vtkColorTransferFunction.newInstance();
      ctfun.addRGBPoint(volumeData.min, 0.2, 0.3, 0.8);
      ctfun.addRGBPoint((volumeData.min + volumeData.max) / 2, 0.95, 0.75, 0.2);
      ctfun.addRGBPoint(volumeData.max, 0.8, 0.15, 0.1);
      const ofun = vtkPiecewiseFunction.newInstance();
      ofun.addPoint(volumeData.min, 0.0);
      ofun.addPoint(volumeData.max * 0.45, 0.15);
      ofun.addPoint(volumeData.max, 0.7);
      actor.getProperty().setRGBTransferFunction(0, ctfun);
      actor.getProperty().setScalarOpacity(0, ofun);
      full.getRenderer().addVolume(actor);
      full.getRenderer().resetCamera();
      full.getRenderWindow().render();
      } catch {
        cleanup();
        cleanup = () => {};
      }
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, [gradeField]);

  return <div ref={ref} className="engine-view" />;
}
