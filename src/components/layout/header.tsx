import React from "react";
import { Button, Layout } from "antd";
import { TransactionOutlined } from "@ant-design/icons";

export const Header: React.FC = () => {
  return (
    <Layout.Header className="app-header">
      <div className="app-header-logo">
        <TransactionOutlined className="app-header-logo-icon" />
        <span className="app-header-logo-text">bill-analysis</span>
      </div>
      <div className="app-header-links">
        <Button type="text" href="https://github.com/qianchiwolong/bill-analysis/issues" target="_blank">问题反馈</Button>
        <Button type="text" href="https://github.com/qianchiwolong/bill-analysis" target="_blank">源码</Button>
      </div>
    </Layout.Header>
  )
}
