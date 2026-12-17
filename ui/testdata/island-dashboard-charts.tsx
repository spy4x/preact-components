// An island: a dashboard's summary, a `KpiGrid` of `Kpi` cards over a `LineChart` and a
// `DonutChart`, the way an app's dashboard renders them (`island-bundle.test.ts`).
import { render } from "preact"
import { DonutChart } from "@spy4x/preact-charts/donut-chart"
import { Kpi, KpiGrid } from "@spy4x/preact-charts/kpi"
import { LineChart } from "@spy4x/preact-charts/line-chart"

function Dashboard() {
  return (
    <div>
      <KpiGrid>
        <Kpi label="Revenue" value="$1,200" change={{ direction: "up", text: "+12%" }} />
        <Kpi label="Orders" value={42} sub="This week" />
      </KpiGrid>
      <LineChart
        title="Orders each day"
        series={[{ name: "Orders", points: [{ x: "Mon", y: 4 }, { x: "Tue", y: 9 }] }]}
      />
      <DonutChart
        title="Orders by channel"
        data={[{ label: "Web", value: 30 }, { label: "Shop", value: 12 }]}
      />
    </div>
  )
}

render(<Dashboard />, document.body)
