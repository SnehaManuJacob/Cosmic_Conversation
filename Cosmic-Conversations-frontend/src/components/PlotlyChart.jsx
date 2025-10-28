import Plot from "react-plotly.js";

export default function PlotlyChart({ data = [], layout = {}, config = {}, ...rest }) {
  return (
    <Plot
      data={data}
      layout={{ autosize: true, ...layout }}
      config={{ responsive: true, displaylogo: false, ...config }}
      useResizeHandler
      style={{ width: "100%", height: "100%" }}
      {...rest}  // <-- this line forwards onClick, onHover, etc.
    />
  );
}
