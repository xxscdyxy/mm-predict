# Model card

Predicts days on first-line therapy (D_PT_respdur) for multiple myeloma patients.
Training data: MMRF CoMMpass (see training_summary.json for N and versions).

## Files

- `xgb_regressor.onnx`: 146 inputs, ONNX vs XGBoost max diff 2.4e-04
- `xgb_classifier.onnx`: 146 inputs, ONNX vs XGBoost max diff 1.2e-07
- `xgb_clinical_regressor.onnx`: 20 inputs, ONNX vs XGBoost max diff 2.4e-04

## Cross-validated test-set performance (step 2)

```
                    model  RMSE_mean        RMSE_95CI  MAE_mean        MAE_95CI      R2_95CI Accuracy_95CI F1_weighted_95CI Precision_weighted_95CI Recall_weighted_95CI AUC_hardlabel_ovr_95CI AUC_prob_ovr_95CI
     FTTransformer_Top146    515.469  476.898-554.040   411.433 384.031-438.836 -0.039-0.214   0.602-0.702      0.560-0.664             0.556-0.647          0.602-0.702            0.522-0.567               NaN
              MMNN_Top146    840.440 371.086-1309.795   477.407 380.550-574.264 -5.000-1.192   0.656-0.722      0.604-0.674             0.620-0.651          0.656-0.722            0.533-0.574               NaN
              XGBoost_All    451.531  428.838-474.225   357.143 339.589-374.696  0.235-0.368   0.667-0.766      0.598-0.709             0.620-0.702          0.667-0.766            0.539-0.575               NaN
   XGBoost_Clinical_Top20    440.413  406.933-473.893   343.530 311.930-375.130  0.306-0.374   0.641-0.788      0.530-0.759             0.614-0.724          0.641-0.788            0.515-0.621               NaN
           XGBoost_Top146    451.784  430.704-472.863   356.212 341.163-371.262  0.225-0.375   0.674-0.761      0.613-0.712             0.632-0.702          0.674-0.761            0.543-0.586               NaN
XGBoost_Top146_Classifier        NaN              NaN       NaN             NaN          NaN   0.677-0.744      0.646-0.712             0.638-0.688          0.677-0.744            0.569-0.611       0.605-0.738
```

## Limitations

- Trained on one cohort (CoMMpass); not externally validated.
- Treatment comparison (changing trtname) shows associations learned from observational data, not causal treatment effects. Use as decision support only.
- Gene expression inputs must be in the same units and pipeline as the training data.
- Missing inputs are filled with the training mean / most common category, which reduces accuracy.
