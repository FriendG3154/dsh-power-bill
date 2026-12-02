# 电量电费查询 · Power Bill

![预览](docs/preview.svg)

打开 DSH 后持续估算本机耗电量（度），并按电价自动折算人民币电费：界面上有实时徽章，模型可用 `power_bill` 工具，`GET /api/power-bill` 提供 JSON 快照。

估算模型：`功率 = totalWatts × CPU利用率`（totalWatts = 设备所有部件的额定瓦数合计，默认 200W，按自己硬件在插件 config 中修改），按采样间隔累加电量；电费 = 电量 × `pricePerKwh`（默认 ¥0.56/度，可按当地电价修改）。

这是负载模型估算，不是电表读数；统计窗口为 DSH 本次启动至当前。
