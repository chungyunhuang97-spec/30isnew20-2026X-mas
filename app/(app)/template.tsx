/**
 * 換頁轉場：每次切 tab 新頁面淡入（導覽列在 layout，不跟著動）。
 * 只動 opacity 不動 transform：transform 會讓頁面裡 position:fixed 的一頁版面（首頁、競標、相機）跑位。
 * 動畫用 backwards 不用 both：both 會讓動畫結束後仍留著一層堆疊，頁面裡的彈窗會被導覽列蓋住。
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="pg-in">{children}</div>;
}
