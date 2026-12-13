# Monetary Note backlog

## Compare income and spending across months

**Status** · Planned

The current assistant can summarize the selected month and compare its spending with the previous month. Extend the on-device tools to answer “Bulan apa pengeluaranku paling besar tahun ini, dan kenapa?” and “Bagaimana pemasukan bulan itu dibandingkan bulan lain?”

- Resolve the requested date range and show it in the answer. Ask for clarification when the range is unclear.
- Group recorded income and expenses separately by month. Identify the highest months, including ties, and compare each with the other months' average.
- Explain which categories and transactions account for the difference. Show rupiah amounts and distinguish recorded changes from guesses about their causes.
- Flag incomplete months and months without entries. Avoid treating missing data as zero spending.
- Support follow-up questions about a specific category or transaction in the same chat. Keep financial records and comparisons on the device.

Test with fictional data spanning a year boundary, tied totals, missing months, an incomplete current month, and a month where income and expenses both increase.
