// A page that breaks shows a message and a way out, never an empty window.
import React from 'react';

const dropBills = () => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('flint-pos:')) localStorage.removeItem(k); } catch { /* storage is optional */ } window.location.reload(); };

export default class Safe extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="empty crash" role="alert"><p><b>Trang này gặp lỗi khi mở.</b></p>
      <div><button className="button primary" onClick={() => window.location.reload()}>Tải lại trang</button>
        {window.location.pathname.endsWith('/pos') && <button className="button" onClick={dropBills}>Bỏ các phiếu đang mở và tải lại</button>}</div></div>;
  }
}
