# Model card

Predicts days on first-line therapy (D_PT_respdur) for multiple myeloma patients.
Training data: MMRF CoMMpass (see training_summary.json for N and versions).

## Files

- `xgb_regressor.onnx`: 20 inputs, ONNX vs XGBoost max diff 1.2e-04
- `xgb_classifier.onnx`: 20 inputs, ONNX vs XGBoost max diff 1.2e-07
- `xgb_clinical_regressor.onnx`: 5 inputs, ONNX vs XGBoost max diff 0.0e+00

## Cross-validated test-set performance (step 2)

```
                   model  RMSE_mean       RMSE_95CI  MAE_mean        MAE_95CI      R2_95CI Accuracy_95CI F1_weighted_95CI Precision_weighted_95CI Recall_weighted_95CI AUC_hardlabel_ovr_95CI AUC_prob_ovr_95CI
             XGBoost_All    160.216 145.354-175.078   132.774 120.103-145.446  0.388-0.584   0.688-0.778      0.661-0.765             0.704-0.796          0.688-0.778            0.588-0.675               NaN
   XGBoost_Clinical_Top5    225.167 198.610-251.724   192.317 162.350-222.284 -0.047-0.064   0.603-0.763      0.452-0.662             0.360-0.587          0.603-0.763            0.500-0.500               NaN
           XGBoost_Top20    158.228 136.644-179.813   128.788 109.586-147.990  0.359-0.628   0.738-0.839      0.698-0.837             0.754-0.831          0.738-0.839            0.584-0.710               NaN
XGBoost_Top20_Classifier        NaN             NaN       NaN             NaN          NaN   0.704-0.818      0.634-0.789             0.621-0.854          0.704-0.818            0.476-0.696       0.639-0.792
```

## Limitations

- Trained on one cohort (CoMMpass); not externally validated.
- Treatment comparison (changing trtname) shows associations learned from observational data, not causal treatment effects. Use as decision support only.
- Gene expression inputs must be in the same units and pipeline as the training data.
- Missing inputs are filled with the training mean / most common category, which reduces accuracy.
