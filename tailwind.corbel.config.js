/** Corbel 套件中心预览页专用 Tailwind 配置。只扫描该页相关文件，避免影响现有套件中心构建。 */
export default {
  content: ["./corbel.html", "./src/corbel-main.tsx", "./src/CorbelCenter.tsx"],
  theme: { extend: {} },
  plugins: [],
};
