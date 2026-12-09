import { App as AntdApp, Button, Upload } from "antd";
import React, { useRef, useState } from "react";
import { RcFile } from "antd/es/upload";
import { CloudUploadOutlined, DownloadOutlined, LineChartOutlined } from "@ant-design/icons";
import { AdapterMap, AdapterList } from '../../adapters';
import { downloadCsvFile } from "../../utils";
import BankMark from '../bank-mark';
import { bankAccent } from '../bank-mark/meta';
import BillChart from '../bill-chart';
import './index.css';

type ResultAction = 'csv' | 'chart';

const Convertor: React.FC = () => {
  const { modal } = AntdApp.useApp();
  const [selectedKey, setSelectedKey] = useState('');
  const [sourceFile, setSourceFile] = useState<File>();
  const [csv, setCsv] = useState<string>();
  const [action, setAction] = useState<ResultAction>();
  const [loadingAction, setLoadingAction] = useState<ResultAction>();
  const convertPromise = useRef<Promise<string> | null>(null);
  const selectedAdapter = selectedKey ? AdapterMap[selectedKey] : undefined;

  const clearFile = () => {
    convertPromise.current = null;
    setSourceFile(undefined);
    setCsv(undefined);
    setAction(undefined);
    setLoadingAction(undefined);
  };

  const handleSelectorChange = (key: string) => {
    setSelectedKey(key);
    clearFile();
  };

  const handleUpload = (file: RcFile) => {
    convertPromise.current = null;
    setSourceFile(file);
    setCsv(undefined);
    setAction(undefined);
    return false;
  };

  const ensureCsv = () => {
    if (csv) return Promise.resolve(csv);
    if (convertPromise.current) return convertPromise.current;
    if (!sourceFile || !selectedAdapter) return Promise.reject(new Error('请先上传账单'));

    const pending = selectedAdapter.converter(sourceFile)
      .then((text) => {
        setCsv(text);
        return text;
      })
      .finally(() => {
        convertPromise.current = null;
      });
    convertPromise.current = pending;
    return pending;
  };

  const handleAction = async (nextAction: ResultAction) => {
    if (!sourceFile || loadingAction) return;
    setLoadingAction(nextAction);
    try {
      const text = await ensureCsv();
      if (nextAction === 'csv') {
        downloadCsvFile(text, sourceFile.name);
      }
      setAction(nextAction);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      modal.error({
        title: '文件解析失败',
        content: message,
        onOk: clearFile,
        afterClose: clearFile,
      });
    } finally {
      setLoadingAction(undefined);
    }
  };

  return (
    <div className="app-convertor">
      <section className="app-convertor-step">
        <h2 className="app-convertor-step-title">1. 选择账单类型</h2>
        <div className="app-bank-grid" role="radiogroup" aria-label="账单类型">
          {AdapterList.map((adapter) => {
            const selected = adapter.key === selectedKey;
            return (
              <button
                key={adapter.key}
                type="button"
                role="radio"
                aria-checked={selected}
                className={selected ? 'app-bank-card is-selected' : 'app-bank-card'}
                style={{ '--bank-accent': bankAccent(adapter.key) } as React.CSSProperties}
                onClick={() => handleSelectorChange(adapter.key)}
              >
                <BankMark bankKey={adapter.key} />
                <span className="app-bank-card-name">{adapter.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {selectedAdapter && (
        <section className="app-convertor-step">
          <h2 className="app-convertor-step-title">2. 上传账单</h2>
          <Upload.Dragger
            className="app-convertor-upload"
            name="file"
            multiple={false}
            showUploadList={false}
            disabled={Boolean(loadingAction)}
            accept={selectedAdapter.sourceFileFormat.map((format) => `.${format}`).join(',')}
            beforeUpload={handleUpload}
          >
            <CloudUploadOutlined className="app-convertor-upload-icon" />
            <p className="ant-upload-text">
              {sourceFile ? `已选择：${sourceFile.name}` : '点击或拖拽文件到此处上传'}
            </p>
            <p className="ant-upload-hint">
              {sourceFile ? '可重新选择文件' : `支持的格式：${selectedAdapter.sourceFileFormat.join('/')}`}
            </p>
          </Upload.Dragger>
        </section>
      )}

      {sourceFile && (
        <section className="app-convertor-step">
          <h2 className="app-convertor-step-title">3. 选择处理方式</h2>
          <div className="app-convertor-actions">
            <Button
              className="app-convertor-action"
              type={action === 'csv' ? 'primary' : 'default'}
              icon={<DownloadOutlined />}
              loading={loadingAction === 'csv'}
              disabled={Boolean(loadingAction) && loadingAction !== 'csv'}
              onClick={() => handleAction('csv')}
            >
              转换为 CSV
            </Button>
            <Button
              className="app-convertor-action"
              type={action === 'chart' ? 'primary' : 'default'}
              icon={<LineChartOutlined />}
              loading={loadingAction === 'chart'}
              disabled={Boolean(loadingAction) && loadingAction !== 'chart'}
              onClick={() => handleAction('chart')}
            >
              分析账单
            </Button>
          </div>
          {action === 'csv' && csv && (
            <p className="app-convertor-result-hint">CSV 已开始下载，文件名与原账单相同。</p>
          )}
        </section>
      )}

      {action === 'chart' && csv ? <BillChart csv={csv} /> : null}
    </div>
  );
};

export default Convertor;
