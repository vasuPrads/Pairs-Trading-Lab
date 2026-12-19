"""Run once to refresh data/raw_close.csv from Yahoo Finance (via yfinance).
Usage:  python data/fetch_data.py
Then:   python data/build_data.py   -> data/market-data.js
"""
import pandas as pd
import yfinance as yf

TICKERS = ["KO", "PEP", "XOM", "CVX", "V", "MA"]
df = yf.download(TICKERS, start="2014-12-01", auto_adjust=True, progress=False, group_by="column")
close = df["Close"][TICKERS]
close.index.name = "Date"
close.to_csv("data/raw_close.csv")
print("saved", close.shape, close.index.min().date(), "->", close.index.max().date())
