import { theme, type ThemeConfig } from 'antd';

export const billAnalysisTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#00E5FF',
    colorInfo: '#00E5FF',
    colorSuccess: '#3DFFB0',
    colorWarning: '#FFB020',
    colorError: '#FF2D8A',
    colorBgBase: '#070B14',
    colorTextBase: '#D7F6FF',
    colorBorder: 'rgba(0, 229, 255, 0.28)',
    borderRadius: 2,
    fontFamily: 'ui-sans-serif, "PingFang SC", "Microsoft YaHei", sans-serif',
    wireframe: false,
  },
  components: {
    Layout: {
      headerBg: 'transparent',
      bodyBg: 'transparent',
      footerBg: 'transparent',
      headerHeight: 72,
    },
    Button: {
      primaryColor: '#041018',
      defaultBg: 'transparent',
    },
    Table: {
      headerBg: 'rgba(0, 229, 255, 0.08)',
      rowHoverBg: 'rgba(0, 229, 255, 0.06)',
    },
  },
};
